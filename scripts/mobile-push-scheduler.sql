-- Operational setup: execute only after the approved backend release.
-- Prerequisite: the production CRON_SECRET is stored in Supabase Vault under
-- mobile_push_cron_secret. Never paste its value into this versioned file.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'mobile_push_cron_secret' AND length(decrypted_secret) >= 32
  ) THEN
    RAISE EXCEPTION 'Configure the matching production CRON_SECRET in Vault first';
  END IF;
END;
$$;

-- pg_net starts the request after commit. A failed wake-up must never roll
-- back the message or its queued jobs. The scheduled run remains the retry.
CREATE OR REPLACE FUNCTION private.wake_mobile_whisper_dispatch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM queued WHERE kind = 'whisper') THEN
    PERFORM net.http_get(
      url := 'https://barberanddragons.com/api/mobile/push/dispatch',
      headers := jsonb_build_object('Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'mobile_push_cron_secret'
      )),
      timeout_milliseconds := 60000
    );
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Whisper dispatch wake-up failed (%)', SQLSTATE;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.wake_mobile_whisper_dispatch() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mobile_whisper_dispatch ON public.mobile_push_jobs;
CREATE TRIGGER mobile_whisper_dispatch AFTER INSERT ON public.mobile_push_jobs
  REFERENCING NEW TABLE AS queued FOR EACH STATEMENT
  EXECUTE FUNCTION private.wake_mobile_whisper_dispatch();

-- A named schedule is updated rather than duplicated on repeated setup.
SELECT cron.schedule(
  'mobile-push-dispatch',
  '*/5 * * * *',
  $job$
  SELECT net.http_get(
    url := 'https://barberanddragons.com/api/mobile/push/dispatch',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret FROM vault.decrypted_secrets
        WHERE name = 'mobile_push_cron_secret'
      )
    ),
    timeout_milliseconds := 60000
  );
  $job$
);
COMMIT;

-- Emergency stop (run separately):
-- DROP TRIGGER IF EXISTS mobile_whisper_dispatch ON public.mobile_push_jobs;
-- SELECT cron.unschedule('mobile-push-dispatch');
