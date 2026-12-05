-- Push alerts for critical Tamagotchi bars. The dispatcher calls the scanner
-- from claim_mobile_push_jobs, so alerts are evaluated while the app is closed.

ALTER TABLE public.mobile_push_devices
  ADD COLUMN IF NOT EXISTS needs boolean NOT NULL DEFAULT false;

ALTER TABLE public.mobile_push_jobs
  ADD COLUMN IF NOT EXISTS character_id uuid,
  ADD COLUMN IF NOT EXISTS stat text;

ALTER TABLE public.mobile_push_jobs
  DROP CONSTRAINT IF EXISTS mobile_push_jobs_kind_check;
ALTER TABLE public.mobile_push_jobs
  ADD CONSTRAINT mobile_push_jobs_kind_check
  CHECK (kind IN ('whisper','session_changed','session_reminder','tamagotchi_need'));

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO service_role;
CREATE TABLE IF NOT EXISTS private.mobile_tamagotchi_need_state (
  character_id uuid NOT NULL REFERENCES public.campaign_characters(id) ON DELETE CASCADE,
  stat text NOT NULL CHECK (stat IN ('hunger','energy','happiness','hygiene')),
  armed boolean NOT NULL DEFAULT true,
  episode bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, stat)
);
ALTER TABLE private.mobile_tamagotchi_need_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.mobile_tamagotchi_need_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.mobile_tamagotchi_need_state TO service_role;

CREATE OR REPLACE FUNCTION private.mobile_tamagotchi_care_stats()
RETURNS TABLE(character_id uuid, campaign_id uuid, assigned_to uuid, stat text, value numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT cc.id, cc.campaign_id, cc.assigned_to, bar.stat,
    greatest(0::numeric, least(100::numeric, round(
      greatest(0::numeric, least(100::numeric, round(coalesce(
        CASE WHEN cc.tamagotchi_state->>bar.stat ~ '^-?[0-9]+([.][0-9]+)?$'
          THEN (cc.tamagotchi_state->>bar.stat)::numeric END,
        bar.default_value
      )))) - CASE WHEN elapsed.hours < 0.05::numeric THEN 0::numeric
        ELSE least(72::numeric, elapsed.hours) END * bar.decay_per_hour
    )))
  FROM public.campaign_characters cc
  JOIN public.campaigns c ON c.id = cc.campaign_id AND c.type = 'long'
  CROSS JOIN (VALUES
    ('hunger', 4.5::numeric, 65::numeric), ('energy', 3.0::numeric, 70::numeric),
    ('happiness', 3.5::numeric, 65::numeric), ('hygiene', 2.5::numeric, 70::numeric)
  ) AS bar(stat, decay_per_hour, default_value)
  CROSS JOIN LATERAL (
    SELECT greatest(0::numeric, extract(epoch FROM (now() - coalesce(
      CASE WHEN cc.tamagotchi_state->>'lastUpdatedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        AND pg_catalog.pg_input_is_valid(cc.tamagotchi_state->>'lastUpdatedAt', 'timestamp with time zone')
        THEN (cc.tamagotchi_state->>'lastUpdatedAt')::timestamptz END,
      now()
    ))) / 3600::numeric) AS hours
  ) elapsed
  WHERE cc.assigned_to IS NOT NULL AND cc.tamagotchi_state IS NOT NULL
    AND (c.gm_id = cc.assigned_to OR EXISTS (
      SELECT 1 FROM public.campaign_members m
      WHERE m.campaign_id = cc.campaign_id AND m.player_id = cc.assigned_to
    ));
$$;
REVOKE ALL ON FUNCTION private.mobile_tamagotchi_care_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.mobile_tamagotchi_care_stats() TO service_role;

CREATE OR REPLACE FUNCTION private.enqueue_mobile_tamagotchi_need_pushes()
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  -- Existing episodes re-arm only after recovery above the hysteresis band.
  UPDATE private.mobile_tamagotchi_need_state s
  SET armed = true, updated_at = now()
  FROM private.mobile_tamagotchi_care_stats() current_stat
  WHERE s.character_id = current_stat.character_id AND s.stat = current_stat.stat
    AND NOT s.armed AND current_stat.value >= 40;

  -- First scan is an episode too when a character is already critical.
  WITH inserted AS (
    INSERT INTO private.mobile_tamagotchi_need_state(character_id, stat, armed, episode)
    SELECT character_id, stat, value > 30, CASE WHEN value <= 30 THEN 1 ELSE 0 END
    FROM private.mobile_tamagotchi_care_stats()
    ON CONFLICT (character_id, stat) DO NOTHING
    RETURNING character_id, stat, armed, episode
  )
  INSERT INTO public.mobile_push_jobs(user_id, token, kind, source_id, campaign_id, character_id, stat)
  SELECT d.user_id, d.token, 'tamagotchi_need',
    inserted.character_id::text || ':' || inserted.stat || ':' || inserted.episode::text,
    current_stat.campaign_id,
    inserted.character_id, inserted.stat
  FROM inserted
  JOIN private.mobile_tamagotchi_care_stats() current_stat
    ON current_stat.character_id = inserted.character_id AND current_stat.stat = inserted.stat
  JOIN public.mobile_push_devices d ON d.user_id = current_stat.assigned_to
  JOIN public.profiles p ON p.id = d.user_id
  WHERE NOT inserted.armed AND d.enabled AND d.needs AND NOT coalesce(p.notifications_disabled, false)
  ON CONFLICT DO NOTHING;

  -- Atomically close each newly critical episode. The row update serializes
  -- concurrent scanner runs and its incremented episode is the dedupe key.
  WITH transitioned AS (
    UPDATE private.mobile_tamagotchi_need_state s
    SET armed = false, episode = s.episode + 1, updated_at = now()
    FROM private.mobile_tamagotchi_care_stats() current_stat
    WHERE s.character_id = current_stat.character_id AND s.stat = current_stat.stat
      AND s.armed AND current_stat.value <= 30
    RETURNING s.character_id, s.stat, s.episode
  )
  INSERT INTO public.mobile_push_jobs(user_id, token, kind, source_id, campaign_id, character_id, stat)
  SELECT d.user_id, d.token, 'tamagotchi_need',
    transitioned.character_id::text || ':' || transitioned.stat || ':' || transitioned.episode::text,
    current_stat.campaign_id,
    transitioned.character_id, transitioned.stat
  FROM transitioned
  JOIN private.mobile_tamagotchi_care_stats() current_stat
    ON current_stat.character_id = transitioned.character_id AND current_stat.stat = transitioned.stat
  JOIN public.mobile_push_devices d ON d.user_id = current_stat.assigned_to
  JOIN public.profiles p ON p.id = d.user_id
  WHERE d.enabled AND d.needs AND NOT coalesce(p.notifications_disabled, false)
  ON CONFLICT DO NOTHING;

END;
$$;
REVOKE ALL ON FUNCTION private.enqueue_mobile_tamagotchi_need_pushes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.enqueue_mobile_tamagotchi_need_pushes() TO service_role;

CREATE OR REPLACE FUNCTION private.rearm_mobile_tamagotchi_need_pushes()
RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE private.mobile_tamagotchi_need_state ep
  SET armed = true, updated_at = now()
  FROM private.mobile_tamagotchi_care_stats() current_stat
  WHERE ep.character_id = NEW.id AND current_stat.character_id = NEW.id
    AND ep.stat = current_stat.stat AND NOT ep.armed AND current_stat.value >= 40;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.rearm_mobile_tamagotchi_need_pushes() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mobile_tamagotchi_need_rearm ON public.campaign_characters;
CREATE TRIGGER mobile_tamagotchi_need_rearm
AFTER UPDATE OF tamagotchi_state ON public.campaign_characters
FOR EACH ROW WHEN (OLD.tamagotchi_state IS DISTINCT FROM NEW.tamagotchi_state)
EXECUTE FUNCTION private.rearm_mobile_tamagotchi_need_pushes();

CREATE OR REPLACE FUNCTION public.claim_mobile_push_jobs(p_limit integer DEFAULT 50)
RETURNS SETOF public.mobile_push_jobs
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  PERFORM private.enqueue_mobile_tamagotchi_need_pushes();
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
  SELECT * INTO s FROM public.sessions WHERE id=j.session_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF j.kind='session_reminder' AND (s.status<>'scheduled' OR s.scheduled_at<=now()
    OR j.source_id<>s.id::text || ':' || s.scheduled_at::text) THEN RETURN false; END IF;
  RETURN EXISTS (SELECT 1 FROM public.session_signups ss WHERE ss.session_id=j.session_id
    AND ss.player_id=j.user_id AND ss.status IN ('confirmed','approved','attended'));
END;
$$;
