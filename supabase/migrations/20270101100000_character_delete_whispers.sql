-- In BEFORE DELETE un RETURN NULL annulla la cancellazione del PG, anche quando
-- arriva a cascata dalla campagna. In DELETE si restituisce OLD.
CREATE OR REPLACE FUNCTION private.close_character_whispers()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  format text;
BEGIN
  SELECT type INTO format FROM public.campaigns WHERE id = OLD.campaign_id;
  IF format IS NULL OR format NOT IN ('quest','oneshot') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NULL;
  END IF;
  IF OLD.assigned_to IS NOT NULL THEN
    UPDATE public.secret_whispers SET archived_at = now()
    WHERE character_id = OLD.id AND archived_at IS NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.assigned_to IS NOT NULL AND format = 'oneshot' THEN
      DELETE FROM public.secret_whispers WHERE character_id = OLD.id;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.close_character_whispers() FROM PUBLIC, anon, authenticated;
