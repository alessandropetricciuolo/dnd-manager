ALTER TABLE public.campaigns ADD COLUMN concluded_at timestamptz;
ALTER TABLE public.campaigns ADD CONSTRAINT campaign_conclusion_format
  CHECK (concluded_at IS NULL OR (type IN ('long','quest') AND long_registrations_open IS FALSE));

-- L'archivio Long conserva il legame con il proprietario anche per campagne private.
CREATE POLICY "Read own concluded Long" ON public.campaigns FOR SELECT TO authenticated
  USING (type = 'long' AND concluded_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.campaign_characters pc
    WHERE pc.campaign_id = campaigns.id AND pc.assigned_to = auth.uid()
  ));

CREATE FUNCTION public.conclude_campaign(p_campaign_id uuid, p_actor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target public.campaigns%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor_id AND role IN ('gm','admin')) THEN
    RAISE EXCEPTION 'campaign_conclusion_forbidden';
  END IF;
  SELECT * INTO target FROM public.campaigns WHERE id = p_campaign_id FOR UPDATE;
  IF NOT FOUND OR target.type IS NULL OR target.type NOT IN ('quest','long') THEN
    RAISE EXCEPTION 'campaign_conclusion_unsupported';
  END IF;
  IF target.concluded_at IS NOT NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.sessions WHERE campaign_id = target.id AND status = 'scheduled') THEN
    RAISE EXCEPTION 'campaign_has_scheduled_sessions';
  END IF;
  IF target.type = 'quest' THEN
    UPDATE public.campaign_characters SET assigned_to = NULL
    WHERE campaign_id = target.id AND assigned_to IS NOT NULL;
  END IF;
  UPDATE public.campaigns SET concluded_at = now(), long_registrations_open = false
  WHERE id = target.id;
END;
$$;
REVOKE ALL ON FUNCTION public.conclude_campaign(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.conclude_campaign(uuid,uuid) TO service_role;

-- Serializza le nuove prenotazioni e le modifiche dei PG con la conclusione.
CREATE FUNCTION public.guard_campaign_conclusion()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_id uuid;
  target public.campaigns%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'campaigns' THEN
    IF OLD.concluded_at IS NOT NULL AND NEW.gm_id IS DISTINCT FROM OLD.gm_id
       AND current_setting('role') = 'service_role'
       AND (to_jsonb(NEW) - 'gm_id' - 'updated_at') = (to_jsonb(OLD) - 'gm_id' - 'updated_at') THEN
      RETURN NEW;
    END IF;
    IF OLD.concluded_at IS NOT NULL OR
       (NEW.concluded_at IS DISTINCT FROM OLD.concluded_at AND current_setting('role') IN ('authenticated','anon')) THEN
      RAISE EXCEPTION 'campaign_concluded';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'session_signups' THEN
    SELECT campaign_id INTO target_id FROM public.sessions WHERE id = NEW.session_id;
  ELSIF TG_OP = 'DELETE' THEN
    target_id := OLD.campaign_id;
  ELSE
    target_id := NEW.campaign_id;
  END IF;
  SELECT * INTO target FROM public.campaigns WHERE id = target_id FOR SHARE;
  IF target.concluded_at IS NOT NULL THEN
    IF TG_TABLE_NAME = 'campaign_characters' AND TG_OP = 'UPDATE' THEN
      -- La cancellazione dell'account deve poter scollegare il giocatore.
      IF NEW.assigned_to IS NULL AND OLD.assigned_to IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = OLD.assigned_to) THEN
        RETURN NEW;
      END IF;
    END IF;
    RAISE EXCEPTION 'campaign_concluded';
  END IF;
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME IN ('campaign_characters', 'sessions') THEN
    IF OLD.campaign_id IS DISTINCT FROM NEW.campaign_id AND EXISTS (
      SELECT 1 FROM public.campaigns WHERE id = OLD.campaign_id AND concluded_at IS NOT NULL
    ) THEN RAISE EXCEPTION 'campaign_concluded'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER campaign_conclusion_guard BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.guard_campaign_conclusion();
CREATE TRIGGER campaign_conclusion_sessions BEFORE INSERT OR UPDATE OF campaign_id, status ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_campaign_conclusion();
CREATE TRIGGER campaign_conclusion_signups BEFORE INSERT OR UPDATE OF session_id, status ON public.session_signups
  FOR EACH ROW EXECUTE FUNCTION public.guard_campaign_conclusion();
CREATE TRIGGER campaign_conclusion_members BEFORE INSERT ON public.campaign_members
  FOR EACH ROW EXECUTE FUNCTION public.guard_campaign_conclusion();
CREATE TRIGGER campaign_conclusion_characters BEFORE INSERT OR UPDATE OR DELETE ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.guard_campaign_conclusion();

-- L'assegnazione One Shot è per giocatore e campagna. Un secondo tavolo già
-- prenotato dallo stesso giocatore continua a usare il medesimo PG.
CREATE FUNCTION public.has_open_oneshot_booking(p_campaign_id uuid, p_player_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sessions s JOIN public.session_signups ss ON ss.session_id = s.id
    WHERE s.campaign_id = p_campaign_id AND s.status = 'scheduled'
      AND ss.player_id = p_player_id AND ss.status IN ('approved','confirmed','attended')
  );
$$;
REVOKE ALL ON FUNCTION public.has_open_oneshot_booking(uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.check_oneshot_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.assigned_to IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.campaigns WHERE id = NEW.campaign_id AND type = 'oneshot'
  ) AND NOT public.has_open_oneshot_booking(NEW.campaign_id, NEW.assigned_to) THEN
    RAISE EXCEPTION 'oneshot_booking_required';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER require_oneshot_booking BEFORE INSERT OR UPDATE OF assigned_to, campaign_id
  ON public.campaign_characters FOR EACH ROW EXECUTE FUNCTION public.check_oneshot_assignment();

CREATE FUNCTION public.release_oneshot_characters()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_id uuid;
  player uuid;
BEGIN
  IF TG_TABLE_NAME = 'sessions' THEN
    target_id := OLD.campaign_id;
  ELSE
    SELECT campaign_id INTO target_id FROM public.sessions WHERE id = OLD.session_id;
    player := OLD.player_id;
  END IF;
  IF EXISTS (SELECT 1 FROM public.campaigns WHERE id = target_id AND type = 'oneshot') THEN
    UPDATE public.campaign_characters pc SET assigned_to = NULL
    WHERE pc.campaign_id = target_id AND pc.assigned_to IS NOT NULL
      AND (player IS NULL OR pc.assigned_to = player)
      AND NOT public.has_open_oneshot_booking(target_id, pc.assigned_to);
  END IF;
  RETURN NULL;
END;
$$;
-- Le ore e i PE leggono ancora assigned_to dopo il passaggio a completed.
CREATE CONSTRAINT TRIGGER release_oneshot_on_close AFTER UPDATE OF status OR DELETE ON public.sessions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.status = 'scheduled') EXECUTE FUNCTION public.release_oneshot_characters();
CREATE CONSTRAINT TRIGGER release_oneshot_on_withdrawal AFTER UPDATE OF status OR DELETE ON public.session_signups
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.status IN ('approved','confirmed','attended')) EXECUTE FUNCTION public.release_oneshot_characters();

-- Recupera le assegnazioni rimaste senza un tavolo confermato.
UPDATE public.campaign_characters pc SET assigned_to = NULL
FROM public.campaigns c
WHERE c.id = pc.campaign_id AND c.type = 'oneshot' AND pc.assigned_to IS NOT NULL
  AND NOT public.has_open_oneshot_booking(c.id, pc.assigned_to);

-- Compatibilità con i client precedenti. Il trigger esegue il rilascio mirato.
CREATE OR REPLACE FUNCTION public.close_oneshot_session_and_reset_assignments(
  p_session_id UUID,
  p_actor_id UUID,
  p_attendance JSONB,
  p_xp_gained INTEGER,
  p_per_player_xp_awards JSONB,
  p_summary TEXT,
  p_gm_private_notes TEXT,
  p_elapsed_hours INTEGER,
  p_hour_updates JSONB,
  p_calendar_config JSONB,
  p_calendar_base_date JSONB
)
RETURNS TABLE(applied_awards INTEGER, skipped_awards INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_session public.sessions%ROWTYPE;
  v_campaign_type TEXT;
BEGIN
  SELECT * INTO v_session FROM public.sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'session_not_found'; END IF;
  IF NOT public.session_actor_can_manage(p_actor_id, v_session.campaign_id) THEN
    RAISE EXCEPTION 'session_close_not_authorized';
  END IF;
  SELECT type INTO v_campaign_type FROM public.campaigns WHERE id = v_session.campaign_id;
  IF v_campaign_type IS DISTINCT FROM 'oneshot' THEN
    RAISE EXCEPTION 'assignment_reset_requires_oneshot';
  END IF;
  IF v_session.status <> 'scheduled' THEN RAISE EXCEPTION 'session_already_closed'; END IF;

  RETURN QUERY SELECT * FROM public.close_session_with_xp_and_hours(
    p_session_id, p_actor_id, p_attendance, p_xp_gained,
    p_per_player_xp_awards, p_summary, p_gm_private_notes,
    p_elapsed_hours, p_hour_updates, p_calendar_config, p_calendar_base_date
  );

END;
$$;
