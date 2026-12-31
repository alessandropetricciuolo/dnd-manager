-- Existing conversations have no reliable read history. Start counting at rollout.
ALTER TABLE public.mobile_push_devices ADD COLUMN whisper_badge boolean NOT NULL DEFAULT false;
ALTER TABLE public.secret_whispers ADD COLUMN read_at timestamptz DEFAULT now();
ALTER TABLE public.secret_whispers ALTER COLUMN read_at DROP DEFAULT;
CREATE INDEX secret_whispers_unread_receiver ON public.secret_whispers (receiver_id, sender_id)
  WHERE read_at IS NULL;

REVOKE UPDATE ON public.secret_whispers FROM PUBLIC, anon, authenticated;
GRANT UPDATE (read_at) ON public.secret_whispers TO authenticated;
CREATE POLICY secret_whispers_read_by_recipient ON public.secret_whispers
  FOR UPDATE TO authenticated
  USING (receiver_id = (select auth.uid()) AND read_at IS NULL)
  WITH CHECK (receiver_id = (select auth.uid()) AND read_at IS NOT NULL);

CREATE FUNCTION private.set_whisper_read_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.read_at := NULL;
  ELSE
    NEW.read_at := coalesce(OLD.read_at, now());
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.set_whisper_read_at() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER secret_whispers_read_at BEFORE INSERT OR UPDATE OF read_at ON public.secret_whispers
  FOR EACH ROW EXECUTE FUNCTION private.set_whisper_read_at();

CREATE FUNCTION public.whisper_unread_count() RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT count(*)::integer FROM public.secret_whispers w
  WHERE w.receiver_id = (select auth.uid()) AND w.read_at IS NULL
    AND NOT private.is_whisper_blocked(w.receiver_id, w.sender_id);
$$;
REVOKE ALL ON FUNCTION public.whisper_unread_count() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whisper_unread_count() TO authenticated;

-- Resolve the count at dispatch, including messages in other campaigns.
-- A NULL result means the message was read, removed or blocked before delivery.
CREATE FUNCTION public.mobile_whisper_push_count(p_job_id bigint) RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT (
    SELECT count(*)::integer FROM public.secret_whispers w
    WHERE w.receiver_id = j.user_id AND w.read_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.whisper_user_blocks b
        WHERE (b.blocker_id = w.sender_id AND b.blocked_id = w.receiver_id)
           OR (b.blocker_id = w.receiver_id AND b.blocked_id = w.sender_id)
      )
  )
  FROM public.mobile_push_jobs j
  JOIN public.secret_whispers source ON source.id = CASE WHEN j.kind = 'whisper' THEN j.source_id::uuid END
    AND source.receiver_id = j.user_id AND source.read_at IS NULL
  WHERE j.id = p_job_id AND j.kind = 'whisper' AND public.mobile_push_job_is_eligible(j.id);
$$;
REVOKE ALL ON FUNCTION public.mobile_whisper_push_count(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_whisper_push_count(bigint) TO service_role;
