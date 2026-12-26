BEGIN;

-- A log entry survives deletion of its subject. Store identifiers and selected
-- operational values only, never a full profile, character sheet or Wiki body.
CREATE TABLE public.admin_operation_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid,
  origin text CHECK (origin IN ('web', 'mobile', 'mcp', 'command_center')),
  campaign_id uuid,
  category text NOT NULL,
  action text NOT NULL,
  subject_id uuid NOT NULL,
  subject_name text,
  player_id uuid,
  previous_player_id uuid,
  related_id uuid,
  revision integer,
  fields text[] NOT NULL DEFAULT '{}',
  previous_values jsonb NOT NULL DEFAULT '{}',
  new_values jsonb NOT NULL DEFAULT '{}'
);

ALTER TABLE public.admin_operation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_operation_events FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX admin_operations_time ON public.admin_operation_events (occurred_at DESC, id DESC);
CREATE INDEX admin_operations_actor ON public.admin_operation_events (actor_id, occurred_at DESC);
CREATE INDEX admin_operations_campaign ON public.admin_operation_events (campaign_id, occurred_at DESC);
CREATE INDEX admin_operations_player ON public.admin_operation_events (player_id, occurred_at DESC);
CREATE INDEX admin_operations_wiki_revision
  ON public.admin_operation_events (subject_id, revision) WHERE category = 'wiki' AND revision IS NOT NULL;

CREATE FUNCTION public.record_admin_operation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  actor uuid := auth.uid();
  channel text := headers->>'x-bd-origin';
  old_row jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
  new_row jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) ELSE '{}'::jsonb END;
  row_data jsonb := CASE WHEN TG_OP = 'DELETE' THEN old_row ELSE new_row END;
  event public.admin_operation_events%ROWTYPE;
  tracked text[];
  value_keys text[] := '{}';
  field_name text;
BEGIN
  -- Client headers can label the channel, but only a verified service-role
  -- request can supply an actor on behalf of another user.
  IF actor IS NULL AND auth.jwt()->>'role' = 'service_role'
    AND headers->>'x-bd-actor' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    actor := (headers->>'x-bd-actor')::uuid;
  END IF;
  event.actor_id := actor;
  IF channel IN ('web', 'mobile', 'mcp', 'command_center') THEN
    event.origin := channel;
  END IF;
  event.action := lower(TG_OP);
  event.subject_id := (row_data->>'id')::uuid;
  event.subject_name := row_data->>'name';
  event.campaign_id := (row_data->>'campaign_id')::uuid;
  event.fields := '{}';
  event.previous_values := '{}';
  event.new_values := '{}';

  CASE TG_TABLE_NAME
    WHEN 'wiki_entities' THEN
      event.category := 'wiki';
      event.revision := (row_data->>'mcp_revision')::integer;
      tracked := ARRAY['name','type','content','attributes','tags','image_url','visibility','is_secret',
        'admin_only','archived_at','global_status','mcp_status','linked_mission_id','is_core',
        'xp_value','include_in_campaign_ai_memory','is_campaign_document','template_id','custom_fields',
        'system_tags','metadata','sort_order','telegram_fallback_id'];
      value_keys := ARRAY['visibility','is_secret','admin_only','mcp_status','global_status'];
    WHEN 'wiki_relationships' THEN
      event.category := 'relationship';
      event.subject_id := (row_data->>'source_id')::uuid;
      event.related_id := coalesce(row_data->>'target_id', row_data->>'target_map_id')::uuid;
      tracked := ARRAY['source_id','target_id','target_map_id','relation_kind','label'];
      value_keys := ARRAY['relation_kind'];
    WHEN 'entity_permissions' THEN
      IF row_data->>'entity_type' <> 'wiki' THEN RETURN NULL; END IF;
      event.category := 'access';
      event.subject_id := (row_data->>'entity_id')::uuid;
      event.player_id := (row_data->>'user_id')::uuid;
      tracked := ARRAY['entity_id','user_id'];
    WHEN 'explorations' THEN
      IF row_data->>'entity_id' IS NULL THEN RETURN NULL; END IF;
      event.category := 'access';
      event.subject_id := (row_data->>'entity_id')::uuid;
      event.player_id := (row_data->>'player_id')::uuid;
      SELECT campaign_id INTO event.campaign_id FROM public.wiki_entities WHERE id = event.subject_id;
      tracked := ARRAY['entity_id','player_id'];
    WHEN 'profiles' THEN
      event.category := 'role';
      event.player_id := event.subject_id;
      tracked := ARRAY['role'];
      value_keys := tracked;
    WHEN 'campaign_parties' THEN
      event.category := 'party';
      tracked := ARRAY['name','color','description'];
    WHEN 'campaign_members' THEN
      event.category := 'member';
      event.player_id := (row_data->>'player_id')::uuid;
      tracked := ARRAY['party_id','xp_earned'];
      value_keys := tracked;
      -- A character's canonical XP is mirrored to campaign_members.
      IF EXISTS (SELECT 1 FROM public.campaign_characters
        WHERE campaign_id = event.campaign_id AND assigned_to = event.player_id) THEN
        tracked := ARRAY['party_id'];
        value_keys := tracked;
      END IF;
    WHEN 'campaign_characters' THEN
      event.category := 'character';
      event.player_id := (row_data->>'assigned_to')::uuid;
      IF TG_OP = 'UPDATE' AND old_row->'assigned_to' IS DISTINCT FROM new_row->'assigned_to' THEN
        event.previous_player_id := (old_row->>'assigned_to')::uuid;
      END IF;
      tracked := ARRAY['assigned_to','current_xp','name','level','character_class','class_subclass',
        'race_slug','subclass_slug','background_slug','background','image_url','sheet_file_path','template_id'];
      value_keys := ARRAY['assigned_to','current_xp','level'];
    ELSE
      RAISE EXCEPTION 'Unsupported operation table';
  END CASE;

  FOREACH field_name IN ARRAY tracked LOOP
    IF old_row->field_name IS NOT DISTINCT FROM new_row->field_name THEN CONTINUE; END IF;
    IF TG_OP = 'UPDATE' THEN event.fields := array_append(event.fields, field_name); END IF;
    IF field_name = ANY(value_keys) THEN
      IF TG_OP <> 'INSERT' THEN
        event.previous_values := event.previous_values || jsonb_build_object(field_name, old_row->field_name);
      END IF;
      IF TG_OP <> 'DELETE' THEN
        event.new_values := event.new_values || jsonb_build_object(field_name, new_row->field_name);
      END IF;
    END IF;
  END LOOP;
  IF TG_OP = 'UPDATE' AND cardinality(event.fields) = 0 THEN
    -- The pre-existing Wiki trigger emits a revision even on a no-op. Mark
    -- that revision so the historical branch won't surface it as an edit.
    IF event.category <> 'wiki' THEN RETURN NULL; END IF;
    event.action := 'unchanged';
    event.subject_name := NULL;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF event.category = 'character' AND 'assigned_to' = ANY(event.fields) THEN
      event.action := CASE WHEN event.player_id IS NULL THEN 'unassign' ELSE 'assign' END;
    ELSIF event.category = 'member' AND 'party_id' = ANY(event.fields) THEN
      event.action := 'move';
    ELSIF 'current_xp' = ANY(event.fields) OR 'xp_earned' = ANY(event.fields) THEN
      event.action := 'xp';
    ELSIF event.category = 'wiki' AND 'archived_at' = ANY(event.fields) THEN
      event.action := CASE WHEN new_row->>'archived_at' IS NULL THEN 'restore' ELSE 'archive' END;
    ELSIF event.category = 'wiki' AND event.fields && ARRAY['visibility','is_secret','admin_only'] THEN
      event.action := 'visibility';
    END IF;
  END IF;

  INSERT INTO public.admin_operation_events (
    actor_id, origin, campaign_id, category, action, subject_id, subject_name, player_id,
    previous_player_id, related_id, revision, fields, previous_values, new_values
  ) VALUES (
    event.actor_id, event.origin, event.campaign_id, event.category, event.action, event.subject_id,
    event.subject_name, event.player_id, event.previous_player_id, event.related_id, event.revision,
    event.fields, event.previous_values, event.new_values
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.record_admin_operation() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER admin_operations_wiki AFTER INSERT OR UPDATE OR DELETE ON public.wiki_entities
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_relations AFTER INSERT OR UPDATE OR DELETE ON public.wiki_relationships
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_access AFTER INSERT OR UPDATE OR DELETE ON public.entity_permissions
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_explorations AFTER INSERT OR DELETE ON public.explorations
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_roles AFTER UPDATE OF role ON public.profiles
  FOR EACH ROW WHEN (OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_parties AFTER INSERT OR UPDATE OR DELETE ON public.campaign_parties
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_members AFTER INSERT OR UPDATE OF party_id, xp_earned OR DELETE ON public.campaign_members
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();
CREATE TRIGGER admin_operations_characters AFTER INSERT OR UPDATE OF assigned_to, current_xp, name, level,
  character_class, class_subclass, race_slug, subclass_slug, background_slug, background, image_url,
  sheet_file_path, template_id OR DELETE ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();

-- Assignment and XP sync previously used two requests and a compensating write.
-- A failed sync must also roll back the assignment and its audit entries.
CREATE FUNCTION public.assign_character_with_xp(
  p_character_id uuid, p_campaign_id uuid, p_player_id uuid, p_actor_id uuid, p_previous_player_id uuid
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  character_row public.campaign_characters%ROWTYPE;
BEGIN
  IF NOT public.session_actor_can_manage(p_actor_id, p_campaign_id) THEN
    RAISE EXCEPTION 'character_assignment_not_authorized';
  END IF;
  SELECT * INTO STRICT character_row FROM public.campaign_characters
    WHERE id = p_character_id AND campaign_id = p_campaign_id FOR UPDATE;
  IF character_row.assigned_to IS DISTINCT FROM p_previous_player_id THEN
    RAISE EXCEPTION 'character_assignment_conflict';
  END IF;
  UPDATE public.campaign_characters SET assigned_to = p_player_id WHERE id = p_character_id;
  IF p_player_id IS NOT NULL THEN
    PERFORM public.set_character_xp_canonical(p_character_id, p_actor_id, character_row.current_xp);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_character_with_xp(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_character_with_xp(uuid,uuid,uuid,uuid,uuid) TO service_role;

-- Keep the existing Wiki audit in place. The same entity/revision can appear
-- in both tables after installation, so prefer the richer event on that key.
CREATE VIEW public.admin_operation_log WITH (security_invoker = true) AS
WITH events AS (
  SELECT 'e' || id AS event_key, false AS historical, occurred_at, actor_id, origin, campaign_id,
    category, action, subject_id, subject_name, player_id, previous_player_id, related_id,
    revision, fields, previous_values, new_values
  FROM public.admin_operation_events
  WHERE action <> 'unchanged'
  UNION ALL
  SELECT 'w' || a.id, true, a.created_at, a.actor_id, NULL, a.campaign_id,
    'wiki', split_part(a.action, '.', 2), a.entity_id, NULL, NULL, NULL, NULL,
    a.revision, '{}'::text[], '{}'::jsonb, '{}'::jsonb
  FROM public.mcp_write_audit a
  WHERE a.action IN ('wiki_entities.insert', 'wiki_entities.update')
    AND NOT EXISTS (
      SELECT 1 FROM public.admin_operation_events e
      WHERE e.category = 'wiki' AND e.action <> 'delete'
        AND e.subject_id = a.entity_id AND e.revision = a.revision
    )
)
SELECT e.*, c.name AS campaign_name,
  coalesce(nullif(trim(concat_ws(' ', actor.first_name, actor.last_name)), ''), actor.display_name, actor.nickname) AS actor_name,
  coalesce(nullif(trim(concat_ws(' ', player.first_name, player.last_name)), ''), player.display_name, player.nickname) AS player_name,
  coalesce(nullif(trim(concat_ws(' ', previous.first_name, previous.last_name)), ''), previous.display_name, previous.nickname) AS previous_player_name,
  coalesce(e.subject_name, w.name) AS subject_label, coalesce(target.name, map.name) AS related_name,
  old_party.name AS previous_party_name, new_party.name AS new_party_name
FROM events e
LEFT JOIN public.campaigns c ON c.id = e.campaign_id
LEFT JOIN public.profiles actor ON actor.id = e.actor_id
LEFT JOIN public.profiles player ON player.id = e.player_id
LEFT JOIN public.profiles previous ON previous.id = e.previous_player_id
LEFT JOIN public.wiki_entities w ON e.category IN ('wiki','relationship','access') AND w.id = e.subject_id
LEFT JOIN public.wiki_entities target ON target.id = e.related_id
LEFT JOIN public.maps map ON map.id = e.related_id
LEFT JOIN public.campaign_parties old_party ON old_party.id = (e.previous_values->>'party_id')::uuid
LEFT JOIN public.campaign_parties new_party ON new_party.id = (e.new_values->>'party_id')::uuid;

REVOKE ALL ON public.admin_operation_log FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.admin_operation_events, public.admin_operation_log TO service_role;
COMMIT;
