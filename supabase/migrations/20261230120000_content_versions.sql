BEGIN;
SET LOCAL lock_timeout = '5s';

-- Previous rows of Wiki entries and characters, kept 90 days so an edit or a
-- deletion can be undone. No foreign keys: versions outlive their subject.
CREATE TABLE public.content_versions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  request_keys text[] NOT NULL DEFAULT '{}',
  actor_id uuid,
  table_name text NOT NULL,
  row_id text NOT NULL,
  operation text NOT NULL CHECK (operation IN ('insert', 'update', 'delete')),
  old_row jsonb,
  new_row jsonb,
  -- Restorable field -> md5 of its value (as jsonb text) after the change,
  -- without play state. A restore compares it to detect later edits.
  changed jsonb NOT NULL DEFAULT '{}'
);

ALTER TABLE public.content_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_versions FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.content_versions_id_seq FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.content_versions TO service_role;
CREATE INDEX content_versions_row ON public.content_versions (table_name, row_id, created_at DESC);
CREATE INDEX content_versions_expiry ON public.content_versions (expires_at);

-- A character sheet without what changes during play. Used by the version
-- capture and by the operation log. It must never raise: that would block saves.
CREATE FUNCTION public.sheet_without_play_state(p_sheet jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  result jsonb := p_sheet;
  dice jsonb;
  features jsonb;
BEGIN
  -- A missing sheet and a sheet holding only play keys are the same thing.
  IF result IS NULL OR jsonb_typeof(result) = 'null' THEN RETURN '{}'; END IF;
  IF jsonb_typeof(result) <> 'object' THEN RETURN result; END IF;
  result := result - ARRAY['temp_hp','death_saves','usedSpellSlots','inspiration','exhaustion','usedArcanum'];

  -- Spending a die or resting can create hit_dice by copying the sheet's total
  -- and die: only values that differ from the sheet are a change.
  dice := result->'hit_dice';
  IF jsonb_typeof(dice) = 'object' THEN
    dice := dice - 'current';
    IF dice->'total' = result->'character_sheet'->'hitDiceTotal' THEN dice := dice - 'total'; END IF;
    IF dice->'die' = result->'character_sheet'->'hitDie' THEN dice := dice - 'die'; END IF;
    result := jsonb_set(result, '{hit_dice}', dice);
  END IF;
  IF result->'hit_dice' IN ('{}'::jsonb, 'null'::jsonb) THEN result := result - 'hit_dice'; END IF;

  -- A rest writes an empty list on sheets that had none.
  features := result->'features';
  IF jsonb_typeof(features) = 'array' THEN
    SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(f.value) = 'object' THEN f.value - 'usesCurrent'
        ELSE f.value END ORDER BY f.position), '[]')
      INTO features FROM jsonb_array_elements(features) WITH ORDINALITY f(value, position);
    result := jsonb_set(result, '{features}', features);
  END IF;
  IF result->'features' IN ('[]'::jsonb, 'null'::jsonb) THEN result := result - 'features'; END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.sheet_without_play_state(jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- No exception handler on purpose: if the copy cannot be saved, the change fails.
CREATE FUNCTION public.capture_content_version()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  headers jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  actor uuid := auth.uid();
  request_key text;
  old_data jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  new_data jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  row_data jsonb := coalesce(old_data, new_data);
  subject text := coalesce(row_data->>'id', md5(row_data::text));
  -- Play state: never a reason for a new version.
  ignored text[] := ARRAY['hit_points','coins_gp','coins_sp','coins_cp','current_xp','tavern_score',
    'tamagotchi_state','pos_x_grid','pos_y_grid','time_offset_hours','calendar_current_date',
    'calendar_anchor_date','calendar_anchor_hours','updated_at','mcp_revision'];
  previous jsonb;
  following jsonb;
  diff jsonb := '{}';
  latest public.content_versions%ROWTYPE;
  stamp timestamptz := clock_timestamp();
BEGIN
  -- Same actor rule as record_admin_operation().
  IF actor IS NULL AND auth.jwt()->>'role' = 'service_role'
    AND headers->>'x-bd-actor' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
    actor := (headers->>'x-bd-actor')::uuid;
  END IF;
  request_key := coalesce(nullif(headers->>'x-bd-request', ''), 'tx:' || txid_current());

  IF TG_OP = 'UPDATE' THEN
    previous := old_data - ignored;
    following := new_data - ignored;
    IF following ? 'rules_snapshot' THEN
      previous := jsonb_set(previous, '{rules_snapshot}', public.sheet_without_play_state(previous->'rules_snapshot'));
      following := jsonb_set(following, '{rules_snapshot}', public.sheet_without_play_state(following->'rules_snapshot'));
    END IF;

    SELECT coalesce(jsonb_object_agg(f.key, md5(f.value::text)), '{}') INTO diff
      FROM jsonb_each(following) f WHERE previous->f.key IS DISTINCT FROM f.value;
    IF diff = '{}'::jsonb THEN RETURN NULL; END IF;

    -- Close saves by one author keep the first previous row. Anonymous writes
    -- never merge, and only the latest version of the row can absorb a save.
    -- Unlinks never merge: re-linking is not captured, so each keeps its link.
    IF actor IS NOT NULL AND TG_NAME <> 'content_versions_unlink' THEN
      SELECT * INTO latest FROM public.content_versions v
        WHERE v.table_name = TG_TABLE_NAME AND v.row_id = subject
        ORDER BY v.created_at DESC, v.id DESC LIMIT 1;
      IF latest.operation = 'update' AND latest.actor_id = actor
        AND latest.created_at > stamp - interval '10 minutes' THEN
        UPDATE public.content_versions SET
          last_at = stamp,
          changed = latest.changed || diff,
          request_keys = CASE WHEN request_key = ANY(latest.request_keys) THEN latest.request_keys
            ELSE array_append(latest.request_keys, request_key) END
        WHERE id = latest.id;
        RETURN NULL;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.content_versions (
    created_at, last_at, expires_at, request_keys, actor_id, table_name, row_id, operation,
    old_row, new_row, changed
  ) VALUES (
    stamp, stamp, stamp + interval '90 days', ARRAY[request_key], actor, TG_TABLE_NAME, subject,
    lower(TG_OP), old_data, CASE WHEN TG_OP = 'INSERT' THEN new_data END, diff
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_content_version() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER content_versions_wiki AFTER UPDATE OR DELETE ON public.wiki_entities
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_characters AFTER UPDATE OR DELETE ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();


-- Linked rows: what a Wiki or character deletion removes or unlinks. Links that
-- can be edited are recorded on every change, so an added one can be undone.
CREATE TRIGGER content_versions_links AFTER INSERT OR UPDATE OR DELETE ON public.wiki_relationships
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_links AFTER INSERT OR UPDATE OR DELETE ON public.entity_permissions
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_links AFTER INSERT OR UPDATE OR DELETE ON public.explorations
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();

CREATE TRIGGER content_versions_delete AFTER DELETE ON public.mission_encounter_monsters
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.eldaria_mcp_grants
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.eldaria_mcp_summaries
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.torneo_team_members
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.torneo2_team_members
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.torneo2_match_participants
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.session_hour_awards
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.tavern_score_events
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_delete AFTER DELETE ON public.session_live_characters
  FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();

-- gazette_event_entities exists in production and test but no repository
-- migration creates it: skip it where it is missing.
DO $$
BEGIN
  IF to_regclass('public.gazette_event_entities') IS NOT NULL THEN
    CREATE TRIGGER content_versions_delete AFTER DELETE ON public.gazette_event_entities
      FOR EACH ROW EXECUTE FUNCTION public.capture_content_version();
  END IF;
END;
$$;

-- Rows that survive a deletion with the link cleared.
CREATE TRIGGER content_versions_unlink AFTER UPDATE OF link_entity_id ON public.map_pins
  FOR EACH ROW WHEN (OLD.link_entity_id IS NOT NULL AND NEW.link_entity_id IS NULL)
  EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_unlink AFTER UPDATE OF wiki_entity_id ON public.maps
  FOR EACH ROW WHEN (OLD.wiki_entity_id IS NOT NULL AND NEW.wiki_entity_id IS NULL)
  EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_unlink AFTER UPDATE OF character_id ON public.session_xp_awards
  FOR EACH ROW WHEN (OLD.character_id IS NOT NULL AND NEW.character_id IS NULL)
  EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_unlink AFTER UPDATE OF winner_character_id ON public.torneo_matches
  FOR EACH ROW WHEN (OLD.winner_character_id IS NOT NULL AND NEW.winner_character_id IS NULL)
  EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_unlink AFTER UPDATE OF winner_character_id ON public.torneo2_matches
  FOR EACH ROW WHEN (OLD.winner_character_id IS NOT NULL AND NEW.winner_character_id IS NULL)
  EXECUTE FUNCTION public.capture_content_version();
CREATE TRIGGER content_versions_unlink AFTER UPDATE OF venue_id, promoted_id ON public.regia_extras
  FOR EACH ROW WHEN ((OLD.venue_id IS NOT NULL AND NEW.venue_id IS NULL)
    OR (OLD.promoted_id IS NOT NULL AND NEW.promoted_id IS NULL))
  EXECUTE FUNCTION public.capture_content_version();

ALTER TABLE public.admin_operation_events ADD COLUMN request_key text;

CREATE OR REPLACE FUNCTION public.record_admin_operation()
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
  -- Same request key rule as capture_content_version().
  event.request_key := coalesce(nullif(headers->>'x-bd-request', ''), 'tx:' || txid_current());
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
        'race_slug','subclass_slug','background_slug','background','image_url','sheet_file_path','template_id',
        'rules_snapshot'];
      -- Compare sheets without play state, as capture_content_version() does.
      IF TG_OP = 'UPDATE' THEN
        old_row := jsonb_set(old_row, '{rules_snapshot}', public.sheet_without_play_state(old_row->'rules_snapshot'));
        new_row := jsonb_set(new_row, '{rules_snapshot}', public.sheet_without_play_state(new_row->'rules_snapshot'));
      END IF;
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
    previous_player_id, related_id, revision, fields, previous_values, new_values, request_key
  ) VALUES (
    event.actor_id, event.origin, event.campaign_id, event.category, event.action, event.subject_id,
    event.subject_name, event.player_id, event.previous_player_id, event.related_id, event.revision,
    event.fields, event.previous_values, event.new_values, event.request_key
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER admin_operations_characters ON public.campaign_characters;
CREATE TRIGGER admin_operations_characters AFTER INSERT OR UPDATE OF assigned_to, current_xp, name, level,
  character_class, class_subclass, race_slug, subclass_slug, background_slug, background, image_url,
  sheet_file_path, template_id, rules_snapshot OR DELETE ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.record_admin_operation();

-- Account deletion does not wait 90 days: drop the versions about that user and
-- their characters, and remove their authorship from the others.
CREATE FUNCTION public.purge_content_versions_for_user(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target text := p_user_id::text;
BEGIN
  DELETE FROM public.content_versions v
  WHERE target IN (v.old_row->>'assigned_to', v.old_row->>'player_id', v.old_row->>'user_id',
      v.new_row->>'assigned_to', v.new_row->>'player_id', v.new_row->>'user_id')
    OR (v.table_name = 'campaign_characters' AND v.row_id IN (
      SELECT c.row_id FROM public.content_versions c
      WHERE c.table_name = 'campaign_characters' AND c.old_row->>'assigned_to' = target));
  UPDATE public.content_versions SET actor_id = NULL WHERE actor_id = p_user_id;
  -- Summaries belong to the Wiki entry: keep them, without the author.
  UPDATE public.content_versions SET
    old_row = CASE WHEN old_row->>'author_id' = target THEN jsonb_set(old_row, '{author_id}', 'null') ELSE old_row END,
    new_row = CASE WHEN new_row->>'author_id' = target THEN jsonb_set(new_row, '{author_id}', 'null') ELSE new_row END
  WHERE table_name = 'eldaria_mcp_summaries' AND target IN (old_row->>'author_id', new_row->>'author_id');
END;
$$;
REVOKE ALL ON FUNCTION public.purge_content_versions_for_user(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.complete_barber_account_deletion(p_user_id uuid, p_admin_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_request_id uuid;
  v_table text;
  v_constraint text;
  v_storage_buckets text;
BEGIN
  IF p_user_id IS NULL OR p_admin_id IS NULL OR p_user_id = p_admin_id THEN
    RAISE EXCEPTION 'Seleziona un account diverso dal tuo.';
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_admin_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account amministratore non disponibile.';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_admin_id AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo un admin attivo può completare la cancellazione.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account già eliminato o non disponibile.';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF nullif(btrim(v_email), '') IS NULL THEN
    RAISE EXCEPTION 'L’account non ha un indirizzo email per la conferma.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.whisper_reports
    WHERE reviewed_at IS NULL AND (reporter_id = p_user_id OR reported_user_id = p_user_id)
  ) THEN
    RAISE EXCEPTION 'Chiudi le segnalazioni Whisper aperte per questo account prima di eliminarlo.';
  END IF;
  SELECT string_agg(b.bucket_id || ' (' || b.total || ')', ', ' ORDER BY b.bucket_id)
  INTO v_storage_buckets
  FROM (
    SELECT bucket_id, count(*) AS total FROM storage.objects
    WHERE owner_id = p_user_id::text GROUP BY bucket_id
  ) b;
  IF v_storage_buckets IS NOT NULL THEN
    RAISE EXCEPTION 'File da gestire nello Storage: %. Verifica quali eliminare o trasferire prima di riprovare.', v_storage_buckets;
  END IF;

  SELECT id INTO v_request_id FROM public.account_deletion_requests
  WHERE user_id = p_user_id AND status IN ('pending', 'in_progress')
  FOR UPDATE;

  IF v_request_id IS NULL THEN
    INSERT INTO public.account_deletion_requests (user_id, status)
    VALUES (p_user_id, 'in_progress')
    RETURNING id INTO v_request_id;
  END IF;

  UPDATE public.campaigns SET gm_id = p_admin_id WHERE gm_id = p_user_id;
  UPDATE public.sessions SET dm_id = p_admin_id WHERE dm_id = p_user_id;
  UPDATE public.characters SET assigned_to = NULL WHERE assigned_to = p_user_id;
  UPDATE public.gm_attachments SET uploaded_by = NULL WHERE uploaded_by = p_user_id;
  UPDATE public.access_grants SET created_by = NULL WHERE created_by = p_user_id;
  UPDATE public.access_grants SET updated_by = NULL WHERE updated_by = p_user_id;
  UPDATE public.access_obligation_responses SET reopened_by = NULL WHERE reopened_by = p_user_id;
  UPDATE public.ai_budget_ledger_entries SET user_id = NULL WHERE user_id = p_user_id;
  UPDATE public.ai_budget_ledgers SET subscription_holder_user_id = NULL WHERE subscription_holder_user_id = p_user_id;

  -- The Auth row, campaign transfers and the queued email commit together.
  UPDATE public.account_deletion_requests
  SET status = 'completed', handled_at = now(), updated_at = now(),
      confirmation_email = v_email
  WHERE id = v_request_id;

  DELETE FROM auth.users WHERE id = p_user_id;
  -- After the delete: its cascades create versions too.
  PERFORM public.purge_content_versions_for_user(p_user_id);
  RETURN v_request_id;
EXCEPTION WHEN foreign_key_violation OR check_violation THEN
  GET STACKED DIAGNOSTICS v_table = TABLE_NAME, v_constraint = CONSTRAINT_NAME;
  RAISE EXCEPTION 'Cancellazione annullata. Verifica i riferimenti in % (%).', v_table, v_constraint;
END;
$$;

COMMIT;
