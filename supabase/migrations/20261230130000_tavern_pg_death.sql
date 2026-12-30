-- Tavern character death: server-side switch-on date and the "dying" push.
-- The feature stays off while death_active_since is empty.

CREATE TABLE IF NOT EXISTS public.tavern_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  death_active_since timestamptz
);
INSERT INTO public.tavern_settings(id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.tavern_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tavern_settings FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.tavern_settings TO service_role;

ALTER TABLE public.mobile_push_jobs
  DROP CONSTRAINT IF EXISTS mobile_push_jobs_kind_check;
ALTER TABLE public.mobile_push_jobs
  ADD CONSTRAINT mobile_push_jobs_kind_check
  CHECK (kind IN ('whisper','session_changed','session_reminder','tamagotchi_need','tamagotchi_dying'));

-- A PG without a player keeps counting: whoever receives it gets the full
-- countdown. The name sorts after prevent_tavern_score_tampering, which must
-- only see what the caller wrote.
CREATE OR REPLACE FUNCTION private.restart_tavern_countdown()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  NEW.tamagotchi_state := NEW.tamagotchi_state || pg_catalog.jsonb_build_object(
    'graceSince', pg_catalog.to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'stateVersion', CASE WHEN NEW.tamagotchi_state->>'stateVersion' ~ '^[0-9]+$'
      THEN (NEW.tamagotchi_state->>'stateVersion')::numeric + 1 ELSE 1 END
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.restart_tavern_countdown() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tavern_restart_countdown ON public.campaign_characters;
CREATE TRIGGER tavern_restart_countdown
  BEFORE UPDATE OF assigned_to ON public.campaign_characters
  FOR EACH ROW
  WHEN (NEW.assigned_to IS NOT NULL AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
    AND pg_catalog.jsonb_typeof(NEW.tamagotchi_state) = 'object')
  EXECUTE FUNCTION private.restart_tavern_countdown();

-- Characters dying right now. Mirrors zeroSinceIso/getTavernLife of the app:
-- same rates and defaults, double precision milliseconds as in JavaScript, so
-- the start of the 48 hours (and therefore source_id) is identical.
CREATE OR REPLACE FUNCTION private.mobile_tavern_dying()
RETURNS TABLE(character_id uuid, campaign_id uuid, assigned_to uuid, source_id text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT target.character_id, target.campaign_id, target.assigned_to,
    target.character_id::text || ':dying:' || floor(life.start_ms / 1000)::bigint::text
  FROM public.tavern_settings settings
  CROSS JOIN (
    SELECT DISTINCT s.character_id, s.campaign_id, s.assigned_to
    FROM private.mobile_tamagotchi_care_stats() s
  ) target
  JOIN public.campaign_characters cc ON cc.id = target.character_id
  CROSS JOIN LATERAL (
    -- Only JSON numbers count; anything else falls back to the default.
    SELECT
      bool_and(bar.value <= 0) AS all_empty,
      max(bar.value::float8 / bar.decay_per_hour) AS hours_to_zero
    FROM (
      SELECT d.decay_per_hour,
        CASE WHEN pg_catalog.jsonb_typeof(cc.tamagotchi_state->d.stat) = 'number'
          THEN greatest(0::numeric, least(100::numeric, round((cc.tamagotchi_state->>d.stat)::numeric)))
          ELSE d.default_value END AS value
      FROM (VALUES
        ('hunger', 4.5::float8, 65::numeric), ('energy', 3.0::float8, 70::numeric),
        ('happiness', 3.5::float8, 65::numeric), ('hygiene', 2.5::float8, 70::numeric)
      ) AS d(stat, decay_per_hour, default_value)
    ) bar
  ) bars
  CROSS JOIN LATERAL (
    SELECT
      CASE WHEN cc.tamagotchi_state->>'lastUpdatedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        AND pg_catalog.pg_input_is_valid(cc.tamagotchi_state->>'lastUpdatedAt', 'timestamp with time zone')
        THEN floor(extract(epoch FROM (cc.tamagotchi_state->>'lastUpdatedAt')::timestamptz) * 1000)::float8
      END AS last_updated_ms,
      CASE WHEN cc.tamagotchi_state->>'dyingSince' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        AND pg_catalog.pg_input_is_valid(cc.tamagotchi_state->>'dyingSince', 'timestamp with time zone')
        THEN floor(extract(epoch FROM (cc.tamagotchi_state->>'dyingSince')::timestamptz) * 1000)::float8
      END AS dying_since_ms,
      CASE WHEN cc.tamagotchi_state->>'graceSince' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        AND pg_catalog.pg_input_is_valid(cc.tamagotchi_state->>'graceSince', 'timestamp with time zone')
        THEN floor(extract(epoch FROM (cc.tamagotchi_state->>'graceSince')::timestamptz) * 1000)::float8
      END AS grace_ms,
      floor(extract(epoch FROM now()) * 1000)::float8 AS now_ms,
      floor(extract(epoch FROM settings.death_active_since) * 1000)::float8 AS active_ms
  ) clock
  CROSS JOIN LATERAL (
    SELECT trunc(clock.last_updated_ms + bars.hours_to_zero * 3600000::float8) AS zero_ms
  ) projection
  CROSS JOIN LATERAL (
    -- dyingSince is trusted only while the four stored bars are empty.
    SELECT CASE
      WHEN bars.all_empty AND clock.dying_since_ms IS NOT NULL THEN clock.dying_since_ms
      WHEN projection.zero_ms <= clock.now_ms THEN projection.zero_ms
    END AS zero_ms
  ) zero
  CROSS JOIN LATERAL (
    SELECT CASE WHEN zero.zero_ms IS NOT NULL
      -- greatest() skips a missing or invalid graceSince.
      THEN greatest(zero.zero_ms, clock.active_ms, clock.grace_ms) END AS start_ms
  ) life
  WHERE clock.active_ms <= clock.now_ms
    AND clock.now_ms < life.start_ms + 48 * 3600000::float8;
$$;
REVOKE ALL ON FUNCTION private.mobile_tavern_dying() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.mobile_tavern_dying() TO service_role;

-- One alert per device and per entry into the dying state: the unique key on
-- (user_id, token, kind, source_id) dedupes repeated scans.
CREATE OR REPLACE FUNCTION private.enqueue_mobile_tavern_dying_pushes()
RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  INSERT INTO public.mobile_push_jobs(user_id, token, kind, source_id, campaign_id, character_id)
  SELECT d.user_id, d.token, 'tamagotchi_dying', dying.source_id, dying.campaign_id, dying.character_id
  FROM private.mobile_tavern_dying() dying
  JOIN public.mobile_push_devices d ON d.user_id = dying.assigned_to
  JOIN public.profiles p ON p.id = d.user_id
  WHERE d.enabled AND d.needs AND NOT coalesce(p.notifications_disabled, false)
  ON CONFLICT DO NOTHING;
$$;
REVOKE ALL ON FUNCTION private.enqueue_mobile_tavern_dying_pushes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.enqueue_mobile_tavern_dying_pushes() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_mobile_push_jobs(p_limit integer DEFAULT 50)
RETURNS SETOF public.mobile_push_jobs
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue_mobile_tamagotchi_need_pushes();
  PERFORM private.enqueue_mobile_tavern_dying_pushes();
  INSERT INTO public.mobile_push_jobs(user_id,token,kind,source_id,campaign_id,session_id)
  SELECT DISTINCT d.user_id,d.token,'session_reminder',s.id::text || ':' || s.scheduled_at::text,s.campaign_id,s.id
  FROM public.sessions s JOIN public.session_signups ss ON ss.session_id=s.id
  JOIN public.mobile_push_devices d ON d.user_id=ss.player_id JOIN public.profiles p ON p.id=d.user_id
  WHERE s.status='scheduled' AND s.scheduled_at > now() AND s.scheduled_at <= now()+interval '1 hour'
    AND ss.status IN ('confirmed','approved') AND d.enabled AND d.sessions
    AND NOT coalesce(p.notifications_disabled,false)
  ON CONFLICT DO NOTHING;
  UPDATE public.mobile_push_jobs SET status=CASE WHEN attempts>=5 THEN 'failed' ELSE 'pending' END
  WHERE status='sending' AND available_at < now();
  DELETE FROM public.mobile_push_jobs WHERE created_at < now()-interval '7 days';
  UPDATE public.mobile_push_jobs SET status='skipped'
  WHERE status='pending' AND created_at < now()-interval '24 hours';
  RETURN QUERY
  WITH candidates AS (
    SELECT id FROM public.mobile_push_jobs WHERE status='pending' AND available_at <= now()
    ORDER BY id FOR UPDATE SKIP LOCKED LIMIT greatest(1,least(p_limit,100))
  )
  UPDATE public.mobile_push_jobs j SET status='sending',attempts=attempts+1,
    available_at=now()+interval '5 minutes'
  FROM candidates c WHERE j.id=c.id RETURNING j.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.mobile_push_job_is_eligible(p_job_id bigint)
RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE j public.mobile_push_jobs; w public.secret_whispers; s public.sessions;
BEGIN
  SELECT * INTO j FROM public.mobile_push_jobs WHERE id=p_job_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF j.kind='whisper' THEN
    SELECT * INTO w FROM public.secret_whispers WHERE id=j.source_id::uuid;
    IF NOT FOUND OR w.receiver_id<>j.user_id THEN RETURN false; END IF;
    RETURN NOT EXISTS (SELECT 1 FROM public.whisper_user_blocks b
      WHERE (b.blocker_id=w.sender_id AND b.blocked_id=w.receiver_id)
        OR (b.blocker_id=w.receiver_id AND b.blocked_id=w.sender_id));
  END IF;
  IF j.kind='tamagotchi_need' THEN
    RETURN EXISTS (
      SELECT 1 FROM private.mobile_tamagotchi_need_state ep
      JOIN public.campaign_characters cc ON cc.id=ep.character_id
      JOIN public.campaigns c ON c.id=cc.campaign_id AND c.type='long'
      JOIN public.mobile_push_devices d ON d.token=j.token AND d.user_id=j.user_id
      JOIN public.profiles p ON p.id=j.user_id
      JOIN private.mobile_tamagotchi_care_stats() current_stat
        ON current_stat.character_id=ep.character_id AND current_stat.stat=ep.stat
      WHERE ep.character_id=j.character_id AND ep.stat=j.stat
        AND j.source_id=j.character_id::text || ':' || j.stat || ':' || ep.episode::text
        AND j.campaign_id=cc.campaign_id
        AND NOT ep.armed AND current_stat.value<=30 AND cc.assigned_to=j.user_id
        AND d.enabled AND d.needs AND NOT coalesce(p.notifications_disabled,false)
    );
  END IF;
  IF j.kind='tamagotchi_dying' THEN
    RETURN EXISTS (
      SELECT 1 FROM private.mobile_tavern_dying() dying
      JOIN public.mobile_push_devices d ON d.token=j.token AND d.user_id=j.user_id
      JOIN public.profiles p ON p.id=j.user_id
      WHERE dying.character_id=j.character_id AND dying.source_id=j.source_id
        AND dying.campaign_id=j.campaign_id AND dying.assigned_to=j.user_id
        AND d.enabled AND d.needs AND NOT coalesce(p.notifications_disabled,false)
    );
  END IF;
  SELECT * INTO s FROM public.sessions WHERE id=j.session_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF j.kind='session_reminder' AND (s.status<>'scheduled' OR s.scheduled_at<=now()
    OR j.source_id<>s.id::text || ':' || s.scheduled_at::text) THEN RETURN false; END IF;
  RETURN EXISTS (SELECT 1 FROM public.session_signups ss WHERE ss.session_id=j.session_id
    AND ss.player_id=j.user_id AND ss.status IN ('confirmed','approved','attended'));
END;
$$;
