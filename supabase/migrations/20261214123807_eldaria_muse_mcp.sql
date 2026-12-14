BEGIN;

-- Separate from the personal Admin connector. The first release starts with no grants.
CREATE TABLE public.eldaria_mcp_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  draft_id uuid NOT NULL REFERENCES public.wiki_entities(id) ON DELETE CASCADE
);

CREATE TABLE public.eldaria_mcp_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id uuid NOT NULL REFERENCES public.eldaria_mcp_grants(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  challenge text NOT NULL,
  code_hash text UNIQUE,
  code_expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  access_hash text UNIQUE,
  access_expires_at timestamptz,
  refresh_hash text UNIQUE,
  used_refresh_hashes text[] NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days')
);
CREATE INDEX eldaria_mcp_sessions_grant_idx ON public.eldaria_mcp_sessions (grant_id);
CREATE INDEX eldaria_mcp_sessions_client_idx ON public.eldaria_mcp_sessions (client_id);

ALTER TABLE public.eldaria_mcp_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eldaria_mcp_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eldaria_mcp_grants, public.eldaria_mcp_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.eldaria_mcp_grants TO service_role;
GRANT UPDATE (id) ON public.eldaria_mcp_grants TO service_role; -- Required for FOR SHARE.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.eldaria_mcp_sessions TO service_role;

CREATE FUNCTION public.eldaria_mcp_exchange(
  p_client text, p_kind text, p_hash text, p_challenge text, p_access text, p_refresh text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  session_row public.eldaria_mcp_sessions%ROWTYPE;
BEGIN
  SELECT s.* INTO session_row
  FROM public.eldaria_mcp_sessions s
  JOIN public.eldaria_mcp_grants g ON g.id = s.grant_id
  JOIN public.profiles p ON p.id = g.user_id AND p.role = 'gm'
  WHERE s.client_id = p_client AND s.expires_at > now() AND (
    (p_kind = 'authorization_code' AND s.code_hash = p_hash AND s.challenge = p_challenge AND s.code_expires_at > now())
    OR (p_kind = 'refresh_token' AND (s.refresh_hash = p_hash OR p_hash = ANY(s.used_refresh_hashes)))
  )
  FOR UPDATE OF s;
  IF NOT FOUND THEN RETURN false; END IF;

  -- Reuse of a rotated refresh token revokes this connection.
  IF p_kind = 'refresh_token' AND session_row.refresh_hash IS DISTINCT FROM p_hash THEN
    DELETE FROM public.eldaria_mcp_sessions WHERE id = session_row.id;
    RETURN false;
  END IF;

  UPDATE public.eldaria_mcp_sessions
  SET code_hash = NULL,
      access_hash = p_access, access_expires_at = now() + interval '1 hour',
      refresh_hash = p_refresh,
      used_refresh_hashes = CASE WHEN p_kind = 'refresh_token'
        THEN array_append(used_refresh_hashes, p_hash) ELSE used_refresh_hashes END
  WHERE id = session_row.id;
  RETURN true;
END;
$$;

CREATE FUNCTION public.eldaria_mcp_wiki(p_token text, p_operation text, p_args jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  eldaria constant uuid := 'd9962add-4d55-42ef-bfd7-96eddfe49969';
  grant_row public.eldaria_mcp_grants%ROWTYPE;
  entity public.wiki_entities%ROWTYPE;
  target_id uuid;
  lines text[];
  line_number integer;
  replacement text;
  previous_actor text;
BEGIN
  -- The live individual grant and GM role are checked for every transport request
  -- and again in the same transaction as each operation.
  SELECT g.* INTO grant_row
  FROM public.eldaria_mcp_sessions s
  JOIN public.eldaria_mcp_grants g ON g.id = s.grant_id
  JOIN public.profiles p ON p.id = g.user_id AND p.role = 'gm'
  WHERE s.access_hash = p_token AND s.access_expires_at > now() AND s.expires_at > now()
  FOR SHARE OF g, p, s;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'unauthorized'); END IF;
  IF p_operation = 'authorize_transport' THEN RETURN '{}'::jsonb; END IF;

  IF p_operation = 'search_lore' THEN
    RETURN jsonb_build_object('entities', coalesce((
      SELECT jsonb_agg(to_jsonb(result) ORDER BY result.name, result.id)
      FROM (
        SELECT w.id, w.type AS kind, w.name, w.mcp_status AS status, w.mcp_revision AS revision
        FROM public.wiki_entities w
        WHERE w.campaign_id = eldaria AND NOT w.admin_only AND NOT w.is_campaign_document
          AND w.archived_at IS NULL
          AND (strpos(lower(w.name), lower(p_args->>'query')) > 0
            OR strpos(lower(w.content->>'body'), lower(p_args->>'query')) > 0)
        ORDER BY w.name, w.id
        LIMIT least(greatest((p_args->>'limit')::integer, 1), 50)
        OFFSET greatest((p_args->>'offset')::integer, 0)
      ) result
    ), '[]'::jsonb));
  END IF;

  IF p_operation IS NULL OR p_operation NOT IN ('get_entity', 'update_draft_line') THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  target_id := (p_args->>'entity_id')::uuid;

  IF p_operation = 'get_entity' THEN
    SELECT w.* INTO entity FROM public.wiki_entities w
    WHERE w.id = target_id AND w.campaign_id = eldaria
      AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL;
  ELSE
    -- Lock the edit target before checking status, visibility and revision.
    SELECT w.* INTO entity FROM public.wiki_entities w
    WHERE w.id = target_id AND w.id = grant_row.draft_id AND w.campaign_id = eldaria
      AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL
      AND w.mcp_status = 'draft' AND w.visibility = 'secret'
    FOR UPDATE;
    IF NOT FOUND OR EXISTS (SELECT 1 FROM public.explorations e WHERE e.entity_id = target_id)
      OR EXISTS (SELECT 1 FROM public.entity_permissions ep
        WHERE ep.campaign_id = eldaria AND ep.entity_type = 'wiki' AND ep.entity_id = target_id)
    THEN RETURN jsonb_build_object('error', 'not_found'); END IF;

    IF entity.mcp_revision IS DISTINCT FROM (p_args->>'revision')::integer THEN
      RETURN jsonb_build_object('error', 'revision_conflict');
    END IF;
    replacement := p_args->>'replacement';
    line_number := (p_args->>'line_number')::integer;
    lines := string_to_array(entity.content->>'body', chr(10));
    IF replacement IS NULL OR length(replacement) > 4000 OR replacement ~ '[\r\n]'
      OR line_number IS NULL OR array_length(lines, 1) IS NULL
      OR line_number NOT BETWEEN 1 AND array_length(lines, 1)
    THEN RETURN jsonb_build_object('error', 'invalid_line'); END IF;

    IF right(lines[line_number], 1) = chr(13) THEN replacement := replacement || chr(13); END IF;
    IF replacement IS DISTINCT FROM lines[line_number] THEN
      lines[line_number] := replacement;
      -- Attribute the existing revision/audit triggers to the authenticated GM.
      previous_actor := current_setting('request.jwt.claim.sub', true);
      PERFORM set_config('request.jwt.claim.sub', grant_row.user_id::text, true);
      UPDATE public.wiki_entities w
      SET content = jsonb_set(w.content, '{body}', to_jsonb(array_to_string(lines, chr(10))))
      WHERE w.id = target_id RETURNING w.* INTO entity;
      PERFORM set_config('request.jwt.claim.sub', coalesce(previous_actor, ''), true);
    END IF;
  END IF;

  IF entity.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  RETURN jsonb_build_object('entity', jsonb_build_object(
    'id', entity.id, 'name', entity.name, 'kind', entity.type,
    'body', coalesce(entity.content->>'body', ''), 'status', entity.mcp_status,
    'revision', entity.mcp_revision
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.eldaria_mcp_exchange(text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eldaria_mcp_wiki(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.eldaria_mcp_exchange(text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.eldaria_mcp_wiki(text, text, jsonb) TO service_role;

COMMIT;
