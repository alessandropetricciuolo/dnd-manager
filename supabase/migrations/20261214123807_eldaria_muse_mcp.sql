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

-- Provenance belongs to the existing Wiki draft. Keep connector ownership and the
-- exact references out of user-editable Wiki attributes.
CREATE TABLE public.eldaria_mcp_summaries (
  entity_id uuid PRIMARY KEY REFERENCES public.wiki_entities(id) ON DELETE CASCADE,
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  sources jsonb NOT NULL CHECK (jsonb_typeof(sources) = 'array' AND jsonb_array_length(sources) BETWEEN 1 AND 20)
);
ALTER TABLE public.eldaria_mcp_summaries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.eldaria_mcp_summaries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.eldaria_mcp_summaries TO service_role;
GRANT UPDATE (sources) ON public.eldaria_mcp_summaries TO service_role;
GRANT USAGE ON SCHEMA mcp_private TO service_role;

-- Only original records can justify a new draft. In particular, never infer
-- audience from an index fragment or from the text of a previously saved summary.
CREATE FUNCTION mcp_private.eldaria_sources_available(p_sources jsonb)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_sources) AS ref(kind text, id uuid)
    WHERE NOT coalesce(CASE ref.kind
      WHEN 'wiki' THEN EXISTS (
        SELECT 1 FROM public.wiki_entities w
        WHERE w.id = ref.id AND w.campaign_id = 'd9962add-4d55-42ef-bfd7-96eddfe49969'
          AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.eldaria_mcp_summaries s WHERE s.entity_id = w.id)
      )
      WHEN 'session_summary' THEN EXISTS (
        SELECT 1 FROM public.sessions s
        WHERE s.id = ref.id AND s.campaign_id = 'd9962add-4d55-42ef-bfd7-96eddfe49969'
          AND s.status = 'completed' AND nullif(btrim(s.session_summary), '') IS NOT NULL
      )
      ELSE false END, false)
  );
$$;

-- The Wiki policy and the service-role MCP reads share the same source check.
-- Run with the owner privileges to read the private provenance and avoid Wiki
-- policy recursion. This function returns only availability, never source data.
CREATE FUNCTION mcp_private.eldaria_summary_visible(p_entity_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.eldaria_mcp_summaries s
    WHERE s.entity_id = p_entity_id AND NOT mcp_private.eldaria_sources_available(s.sources)
  );
$$;
REVOKE ALL ON FUNCTION mcp_private.eldaria_sources_available(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION mcp_private.eldaria_summary_visible(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION mcp_private.eldaria_sources_available(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION mcp_private.eldaria_summary_visible(uuid) TO authenticated, service_role;

CREATE POLICY "Eldaria summary sources must remain available"
ON public.wiki_entities AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  campaign_id <> 'd9962add-4d55-42ef-bfd7-96eddfe49969'
  OR public.is_global_admin() OR mcp_private.eldaria_summary_visible(id)
);

-- Propagate explicit Solo Admin classification to derived Wiki rows and cached
-- chunks, including readers whose server-side client bypasses RLS.
CREATE FUNCTION mcp_private.protect_eldaria_derived_summaries()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_WHEN = 'BEFORE' THEN
    IF NOT mcp_private.eldaria_summary_visible(NEW.id) THEN
      RAISE EXCEPTION 'eldaria_summary_has_unavailable_sources' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  WITH protected_summaries AS (
    UPDATE public.wiki_entities w SET admin_only = true
    FROM public.eldaria_mcp_summaries d
    WHERE w.id = d.entity_id AND w.campaign_id = NEW.campaign_id AND NOT w.admin_only
      AND d.sources @> jsonb_build_array(jsonb_build_object('kind', 'wiki', 'id', NEW.id))
    RETURNING w.id
  )
  UPDATE public.campaign_memory_chunks m SET admin_only = true
  FROM protected_summaries s
  WHERE m.campaign_id = NEW.campaign_id AND m.source_type = 'wiki' AND m.source_id = s.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION mcp_private.protect_eldaria_derived_summaries() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_eldaria_derived_summaries
AFTER UPDATE OF admin_only, is_campaign_document ON public.wiki_entities
FOR EACH ROW WHEN (
  NEW.campaign_id = 'd9962add-4d55-42ef-bfd7-96eddfe49969'
  AND ((NEW.admin_only AND NOT OLD.admin_only) OR (NEW.is_campaign_document AND NOT OLD.is_campaign_document))
)
EXECUTE FUNCTION mcp_private.protect_eldaria_derived_summaries();

CREATE TRIGGER keep_eldaria_derived_summaries_protected
BEFORE UPDATE OF admin_only ON public.wiki_entities
FOR EACH ROW WHEN (
  NEW.campaign_id = 'd9962add-4d55-42ef-bfd7-96eddfe49969'
  AND OLD.admin_only AND NOT NEW.admin_only
)
EXECUTE FUNCTION mcp_private.protect_eldaria_derived_summaries();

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
  source_refs jsonb;
  draft_title text;
  draft_body text;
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

  IF p_operation = 'search_memory' THEN
    RETURN jsonb_build_object('sources', coalesce((
      SELECT jsonb_agg(to_jsonb(result) ORDER BY result.updated_at DESC, result.kind, result.id)
      FROM (
        SELECT * FROM (
          SELECT w.id,
            CASE WHEN d.entity_id IS NOT NULL THEN 'memory_summary' ELSE 'wiki' END AS kind,
            w.name AS title, w.updated_at, w.mcp_status AS status
          FROM public.wiki_entities w
          LEFT JOIN public.eldaria_mcp_summaries d ON d.entity_id = w.id
          WHERE w.campaign_id = eldaria AND NOT w.admin_only AND NOT w.is_campaign_document
            AND w.archived_at IS NULL AND mcp_private.eldaria_summary_visible(w.id)
            AND (strpos(lower(w.name), lower(p_args->>'query')) > 0
              OR strpos(lower(w.content->>'body'), lower(p_args->>'query')) > 0)
          UNION ALL
          SELECT s.id, 'session_summary', s.title, s.updated_at, 'completed'
          FROM public.sessions s
          WHERE s.campaign_id = eldaria AND s.status = 'completed'
            AND nullif(btrim(s.session_summary), '') IS NOT NULL
            AND (strpos(lower(s.title), lower(p_args->>'query')) > 0
              OR strpos(lower(s.session_summary), lower(p_args->>'query')) > 0)
        ) matches
        ORDER BY updated_at DESC, kind, id
        LIMIT least(greatest((p_args->>'limit')::integer, 1), 50)
        OFFSET greatest((p_args->>'offset')::integer, 0)
      ) result
    ), '[]'::jsonb));
  END IF;

  IF p_operation = 'get_session_summary' THEN
    RETURN coalesce((
      SELECT jsonb_build_object('source', jsonb_build_object(
        'id', s.id, 'kind', 'session_summary', 'title', s.title, 'body', s.session_summary,
        'scheduled_at', s.scheduled_at, 'updated_at', s.updated_at
      ))
      FROM public.sessions s WHERE s.id = (p_args->>'session_id')::uuid
        AND s.campaign_id = eldaria AND s.status = 'completed'
        AND nullif(btrim(s.session_summary), '') IS NOT NULL
    ), jsonb_build_object('error', 'not_found'));
  END IF;

  IF p_operation IN ('create_memory_summary', 'update_memory_summary') THEN
    source_refs := p_args->'sources';
    draft_title := btrim(p_args->>'title');
    draft_body := p_args->>'body';
    IF draft_title IS NULL OR length(draft_title) NOT BETWEEN 1 AND 200
      OR draft_body IS NULL OR length(draft_body) > 30000 OR btrim(draft_body) = ''
      OR jsonb_typeof(source_refs) IS DISTINCT FROM 'array'
    THEN RETURN jsonb_build_object('error', 'invalid_summary'); END IF;
    IF jsonb_array_length(source_refs) NOT BETWEEN 1 AND 20
    THEN RETURN jsonb_build_object('error', 'invalid_summary'); END IF;
    -- Serialize saving a summary with reclassification of any cited Wiki row.
    PERFORM w.id FROM public.wiki_entities w
    JOIN jsonb_to_recordset(source_refs) AS ref(kind text, id uuid) ON ref.kind = 'wiki' AND ref.id = w.id
    WHERE w.campaign_id = eldaria AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL
    ORDER BY w.id FOR SHARE OF w;
    IF NOT mcp_private.eldaria_sources_available(source_refs)
    THEN RETURN jsonb_build_object('error', 'unavailable_sources'); END IF;

    IF p_operation = 'update_memory_summary' THEN
      target_id := (p_args->>'entity_id')::uuid;
      SELECT w.* INTO entity FROM public.wiki_entities w
      JOIN public.eldaria_mcp_summaries d ON d.entity_id = w.id AND d.author_id = grant_row.user_id
      WHERE w.id = target_id AND w.campaign_id = eldaria AND NOT w.admin_only AND NOT w.is_campaign_document
        AND w.archived_at IS NULL AND w.mcp_status = 'draft' AND w.visibility = 'secret'
        AND mcp_private.eldaria_summary_visible(w.id)
      FOR UPDATE OF w;
      IF NOT FOUND OR EXISTS (SELECT 1 FROM public.explorations e WHERE e.entity_id = target_id)
        OR EXISTS (SELECT 1 FROM public.entity_permissions ep
          WHERE ep.campaign_id = eldaria AND ep.entity_type = 'wiki' AND ep.entity_id = target_id)
      THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
      IF entity.mcp_revision IS DISTINCT FROM (p_args->>'revision')::integer
      THEN RETURN jsonb_build_object('error', 'revision_conflict'); END IF;
      IF NOT source_refs @> (SELECT d.sources FROM public.eldaria_mcp_summaries d WHERE d.entity_id = target_id)
      THEN RETURN jsonb_build_object('error', 'missing_previous_sources'); END IF;
    END IF;

    previous_actor := current_setting('request.jwt.claim.sub', true);
    PERFORM set_config('request.jwt.claim.sub', grant_row.user_id::text, true);
    IF p_operation = 'create_memory_summary' THEN
      INSERT INTO public.wiki_entities
        (campaign_id, type, name, content, visibility, is_secret, admin_only, is_campaign_document, mcp_status,
         include_in_campaign_ai_memory)
      VALUES (eldaria, 'lore', draft_title, jsonb_build_object('body', draft_body),
        'secret', true, false, false, 'draft', false)
      RETURNING * INTO entity;
      INSERT INTO public.eldaria_mcp_summaries (entity_id, author_id, sources)
      VALUES (entity.id, grant_row.user_id, source_refs);
    ELSE
      UPDATE public.wiki_entities w SET name = draft_title, content = jsonb_set(w.content, '{body}', to_jsonb(draft_body))
      WHERE w.id = target_id RETURNING w.* INTO entity;
      UPDATE public.eldaria_mcp_summaries SET sources = source_refs WHERE entity_id = target_id;
    END IF;
    PERFORM set_config('request.jwt.claim.sub', coalesce(previous_actor, ''), true);
    RETURN jsonb_build_object('entity', jsonb_build_object(
      'id', entity.id, 'name', entity.name, 'kind', 'memory_summary', 'body', entity.content->>'body',
      'status', entity.mcp_status, 'revision', entity.mcp_revision, 'sources', source_refs
    ));
  END IF;

  IF p_operation = 'search_lore' THEN
    RETURN jsonb_build_object('entities', coalesce((
      SELECT jsonb_agg(to_jsonb(result) ORDER BY result.name, result.id)
      FROM (
        SELECT w.id, w.type AS kind, w.name, w.mcp_status AS status, w.mcp_revision AS revision
        FROM public.wiki_entities w
        WHERE w.campaign_id = eldaria AND NOT w.admin_only AND NOT w.is_campaign_document
          AND w.archived_at IS NULL AND mcp_private.eldaria_summary_visible(w.id)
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
      AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL
      AND mcp_private.eldaria_summary_visible(w.id);
  ELSE
    -- Lock the edit target before checking status, visibility and revision.
    SELECT w.* INTO entity FROM public.wiki_entities w
    WHERE w.id = target_id AND w.id = grant_row.draft_id AND w.campaign_id = eldaria
      AND NOT w.admin_only AND NOT w.is_campaign_document AND w.archived_at IS NULL
      AND w.mcp_status = 'draft' AND w.visibility = 'secret'
      AND NOT EXISTS (SELECT 1 FROM public.eldaria_mcp_summaries d WHERE d.entity_id = w.id)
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
    'revision', entity.mcp_revision,
    'sources', (SELECT d.sources FROM public.eldaria_mcp_summaries d WHERE d.entity_id = entity.id)
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.eldaria_mcp_exchange(text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.eldaria_mcp_wiki(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.eldaria_mcp_exchange(text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.eldaria_mcp_wiki(text, text, jsonb) TO service_role;

COMMIT;
