-- Tavern score milestones: one alert to every user when a Long PG reaches
-- 10000, 25000, 50000, 100000 points and then every 50000.
-- Apply after the Web deploy that knows how to describe the new job kind.

ALTER TABLE public.mobile_push_jobs
  ADD COLUMN IF NOT EXISTS details jsonb;
ALTER TABLE public.mobile_push_jobs
  DROP CONSTRAINT IF EXISTS mobile_push_jobs_kind_check;
ALTER TABLE public.mobile_push_jobs
  ADD CONSTRAINT mobile_push_jobs_kind_check
  CHECK (kind IN ('whisper','session_changed','session_reminder','tamagotchi_need','tamagotchi_dying','tavern_milestone'));

-- Highest milestone ever reached, so a resurrected PG does not alert twice.
CREATE TABLE IF NOT EXISTS private.tavern_milestone_state (
  character_id uuid PRIMARY KEY REFERENCES public.campaign_characters(id) ON DELETE CASCADE,
  highest bigint NOT NULL
);
ALTER TABLE private.tavern_milestone_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.tavern_milestone_state FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.tavern_milestone(score bigint)
RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN score >= 100000 THEN score / 50000 * 50000
    WHEN score >= 50000 THEN 50000
    WHEN score >= 25000 THEN 25000
    WHEN score >= 10000 THEN 10000
  END::bigint;
$$;
REVOKE ALL ON FUNCTION private.tavern_milestone(bigint) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.enqueue_tavern_milestone_pushes()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  reached bigint := private.tavern_milestone(NEW.tavern_score);
  campaign_name text;
BEGIN
  SELECT c.name INTO campaign_name FROM public.campaigns c
  WHERE c.id = NEW.campaign_id AND c.type = 'long' AND c.concluded_at IS NULL;
  IF NOT FOUND THEN RETURN NEW; END IF;

  -- The row lock of the upsert lets only one concurrent update fan out.
  INSERT INTO private.tavern_milestone_state AS state (character_id, highest)
  VALUES (NEW.id, reached)
  ON CONFLICT (character_id) DO UPDATE SET highest = excluded.highest
  WHERE state.highest < excluded.highest;
  IF NOT FOUND THEN RETURN NEW; END IF;

  -- Every user with notifications on: no category switch applies.
  INSERT INTO public.mobile_push_jobs(user_id, token, kind, source_id, campaign_id, character_id, details)
  SELECT d.user_id, d.token, 'tavern_milestone', NEW.id::text || ':milestone:' || reached::text,
    NEW.campaign_id, NEW.id,
    pg_catalog.jsonb_build_object('characterName', NEW.name, 'campaignName', campaign_name, 'milestone', reached)
  FROM public.mobile_push_devices d
  JOIN public.profiles p ON p.id = d.user_id
  WHERE d.enabled AND NOT coalesce(p.notifications_disabled, false)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.enqueue_tavern_milestone_pushes() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS tavern_milestone_push ON public.campaign_characters;
CREATE TRIGGER tavern_milestone_push
  AFTER UPDATE OF tavern_score ON public.campaign_characters
  FOR EACH ROW
  WHEN (NEW.tavern_score > OLD.tavern_score AND NEW.tavern_score >= 10000 AND NEW.assigned_to IS NOT NULL)
  EXECUTE FUNCTION private.enqueue_tavern_milestone_pushes();

-- Milestones already passed at release do not alert.
INSERT INTO private.tavern_milestone_state(character_id, highest)
SELECT id, private.tavern_milestone(tavern_score)
FROM public.campaign_characters
WHERE tavern_score >= 10000
ON CONFLICT (character_id) DO NOTHING;

-- Milestone alerts go last in the queue: whispers, sessions and needs first.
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
    ORDER BY (kind = 'tavern_milestone'), id FOR UPDATE SKIP LOCKED LIMIT greatest(1,least(p_limit,100))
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
  IF j.kind='tavern_milestone' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.campaign_characters cc
      JOIN public.mobile_push_devices d ON d.token=j.token AND d.user_id=j.user_id
      JOIN public.profiles p ON p.id=j.user_id
      WHERE cc.id=j.character_id AND cc.campaign_id=j.campaign_id
        AND d.enabled AND NOT coalesce(p.notifications_disabled,false)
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
