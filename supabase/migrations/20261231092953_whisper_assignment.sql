-- Un messaggio rimane associato al PG che aveva il giocatore al momento dell'invio.
ALTER TABLE public.secret_whispers
  ADD COLUMN character_id uuid REFERENCES public.campaign_characters(id) ON DELETE SET NULL,
  ADD COLUMN archived_at timestamptz;
CREATE INDEX secret_whispers_character ON public.secret_whispers(character_id);

-- Conserva lo storico preesistente. I messaggi senza assegnazione verificabile
-- nelle avventure brevi restano visibili solo alla Regia.
UPDATE public.secret_whispers w
SET character_id = (
  SELECT pc.id FROM public.campaign_characters pc
  WHERE pc.campaign_id = c.id AND pc.assigned_to =
    CASE WHEN w.sender_id = c.gm_id THEN w.receiver_id ELSE w.sender_id END
  ORDER BY pc.created_at DESC, pc.id LIMIT 1
)
FROM public.campaigns c WHERE c.id = w.campaign_id AND c.type IN ('quest','oneshot');
UPDATE public.secret_whispers w SET archived_at = now()
FROM public.campaigns c
WHERE c.id = w.campaign_id AND c.type IN ('quest','oneshot') AND w.character_id IS NULL;

CREATE FUNCTION private.bind_whisper_character()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target public.campaigns%ROWTYPE;
  player uuid;
BEGIN
  SELECT * INTO target FROM public.campaigns WHERE id = NEW.campaign_id FOR SHARE;
  IF NOT FOUND OR target.concluded_at IS NOT NULL THEN
    RAISE EXCEPTION 'La campagna è conclusa.';
  END IF;
  IF NEW.sender_id = target.gm_id THEN
    player := NEW.receiver_id;
  ELSIF NEW.receiver_id = target.gm_id THEN
    player := NEW.sender_id;
  ELSE
    RAISE EXCEPTION 'Il destinatario deve essere il GM della campagna.';
  END IF;
  NEW.archived_at := NULL;
  NEW.character_id := NULL;
  IF target.type IN ('long','quest','oneshot') THEN
    SELECT pc.id INTO NEW.character_id FROM public.campaign_characters pc
    WHERE pc.campaign_id = target.id AND pc.assigned_to = player
    ORDER BY pc.created_at DESC, pc.id LIMIT 1 FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Per inviare un Whisper serve un PG assegnato.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.bind_whisper_character() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER whisper_bind_character BEFORE INSERT ON public.secret_whispers
  FOR EACH ROW EXECUTE FUNCTION private.bind_whisper_character();

CREATE FUNCTION private.close_character_whispers()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  format text;
BEGIN
  SELECT type INTO format FROM public.campaigns WHERE id = OLD.campaign_id;
  IF format IS NULL OR format NOT IN ('quest','oneshot') THEN RETURN NULL; END IF;
  IF OLD.assigned_to IS NOT NULL THEN
    UPDATE public.secret_whispers SET archived_at = now()
    WHERE character_id = OLD.id AND archived_at IS NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.assigned_to IS NOT NULL AND format = 'oneshot' THEN
      DELETE FROM public.secret_whispers WHERE character_id = OLD.id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.close_character_whispers() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER whisper_on_assignment AFTER UPDATE OF assigned_to ON public.campaign_characters
  FOR EACH ROW WHEN (OLD.assigned_to IS DISTINCT FROM NEW.assigned_to)
  EXECUTE FUNCTION private.close_character_whispers();
CREATE TRIGGER whisper_on_character_delete BEFORE DELETE ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION private.close_character_whispers();

CREATE FUNCTION private.clear_quest_whispers()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.secret_whispers WHERE campaign_id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.clear_quest_whispers() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER whisper_on_quest_conclusion AFTER UPDATE OF concluded_at ON public.campaigns
  FOR EACH ROW WHEN (NEW.type = 'quest' AND OLD.concluded_at IS NULL AND NEW.concluded_at IS NOT NULL)
  EXECUTE FUNCTION private.clear_quest_whispers();

DROP POLICY IF EXISTS secret_whispers_select ON public.secret_whispers;
CREATE POLICY secret_whispers_select ON public.secret_whispers FOR SELECT TO authenticated
  USING (
    (archived_at IS NULL AND (sender_id = auth.uid() OR receiver_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = campaign_id AND c.gm_id = auth.uid())
    OR (archived_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin'
    ))
  );
DROP POLICY IF EXISTS secret_whispers_read_by_recipient ON public.secret_whispers;
CREATE POLICY secret_whispers_read_by_recipient ON public.secret_whispers FOR UPDATE TO authenticated
  USING (receiver_id = auth.uid() AND read_at IS NULL AND archived_at IS NULL)
  WITH CHECK (receiver_id = auth.uid() AND read_at IS NOT NULL AND archived_at IS NULL);

CREATE OR REPLACE FUNCTION public.whisper_unread_count() RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT count(*)::integer FROM public.secret_whispers w
  WHERE w.receiver_id = (select auth.uid()) AND w.read_at IS NULL AND w.archived_at IS NULL
    AND NOT private.is_whisper_blocked(w.receiver_id, w.sender_id);
$$;
REVOKE ALL ON FUNCTION public.whisper_unread_count() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.whisper_unread_count() TO authenticated;

-- Resolve the count at dispatch, including messages in other campaigns.
-- A NULL result means the message was read, removed or blocked before delivery.
CREATE OR REPLACE FUNCTION public.mobile_whisper_push_count(p_job_id bigint) RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT (
    SELECT count(*)::integer FROM public.secret_whispers w
    WHERE w.receiver_id = j.user_id AND w.read_at IS NULL AND w.archived_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.whisper_user_blocks b
        WHERE (b.blocker_id = w.sender_id AND b.blocked_id = w.receiver_id)
           OR (b.blocker_id = w.receiver_id AND b.blocked_id = w.sender_id)
      )
  )
  FROM public.mobile_push_jobs j
  JOIN public.secret_whispers source ON source.id = CASE WHEN j.kind = 'whisper' THEN j.source_id::uuid END
    AND source.receiver_id = j.user_id AND source.read_at IS NULL AND source.archived_at IS NULL
  WHERE j.id = p_job_id AND j.kind = 'whisper' AND public.mobile_push_job_is_eligible(j.id);
$$;
REVOKE ALL ON FUNCTION public.mobile_whisper_push_count(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobile_whisper_push_count(bigint) TO service_role;
