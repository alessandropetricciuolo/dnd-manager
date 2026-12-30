BEGIN;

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
    -- A missing sheet and a sheet holding only play keys are the same thing.
    IF following ? 'rules_snapshot' THEN
      IF jsonb_typeof(previous->'rules_snapshot') IN ('object', 'null') THEN
        previous := jsonb_set(previous, '{rules_snapshot}',
          CASE WHEN jsonb_typeof(previous->'rules_snapshot') = 'null' THEN '{}'::jsonb
          ELSE (previous->'rules_snapshot') - ARRAY['temp_hp','death_saves','usedSpellSlots'] END);
      END IF;
      IF jsonb_typeof(following->'rules_snapshot') IN ('object', 'null') THEN
        following := jsonb_set(following, '{rules_snapshot}',
          CASE WHEN jsonb_typeof(following->'rules_snapshot') = 'null' THEN '{}'::jsonb
          ELSE (following->'rules_snapshot') - ARRAY['temp_hp','death_saves','usedSpellSlots'] END);
      END IF;
    END IF;

    SELECT coalesce(jsonb_object_agg(f.key, md5(f.value::text)), '{}') INTO diff
      FROM jsonb_each(following) f WHERE previous->f.key IS DISTINCT FROM f.value;
    IF diff = '{}'::jsonb THEN RETURN NULL; END IF;

    -- Close saves by one author keep the first previous row. Anonymous writes
    -- never merge, and only the latest version of the row can absorb a save.
    IF actor IS NOT NULL THEN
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

COMMIT;
