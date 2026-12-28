-- CAM-06, PG-02: i PG Daggerheart non hanno PE né monete D&D e non entrano nella live D&D.
BEGIN;

SET LOCAL lock_timeout = '5s';

-- Rifiuta solo un cambio di valore: assegnazione e chiusura sessione riscrivono lo stesso PE (zero)
-- e devono continuare a funzionare, come nome, livello, scheda e ritratto.
CREATE OR REPLACE FUNCTION public.block_daggerheart_dnd_values()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF coalesce(NEW.rules_snapshot ->> 'system', '') <> 'daggerheart' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.current_xp, 0) <> 0 THEN
      RAISE EXCEPTION 'daggerheart_xp_blocked' USING ERRCODE = '23514';
    END IF;
    IF coalesce(NEW.coins_gp, 0) <> 0 OR coalesce(NEW.coins_sp, 0) <> 0 OR coalesce(NEW.coins_cp, 0) <> 0 THEN
      RAISE EXCEPTION 'daggerheart_coins_blocked' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF NEW.current_xp IS DISTINCT FROM OLD.current_xp THEN
      RAISE EXCEPTION 'daggerheart_xp_blocked' USING ERRCODE = '23514';
    END IF;
    IF (NEW.coins_gp, NEW.coins_sp, NEW.coins_cp) IS DISTINCT FROM (OLD.coins_gp, OLD.coins_sp, OLD.coins_cp) THEN
      RAISE EXCEPTION 'daggerheart_coins_blocked' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_daggerheart_dnd_values() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_daggerheart_dnd_values ON public.campaign_characters;
CREATE TRIGGER block_daggerheart_dnd_values
  BEFORE INSERT OR UPDATE OF current_xp, coins_gp, coins_sp, coins_cp ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.block_daggerheart_dnd_values();

-- Ogni comando live (avvio e aggiornamento) passa da questa tabella: un rifiuto qui annulla
-- l'intero session_live_command. La disattivazione resta possibile.
CREATE OR REPLACE FUNCTION public.block_daggerheart_dnd_live()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.active AND EXISTS (
    SELECT 1 FROM public.campaign_characters
    WHERE id = NEW.character_id AND rules_snapshot ->> 'system' = 'daggerheart'
  ) THEN
    RAISE EXCEPTION 'daggerheart_live_blocked' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_daggerheart_dnd_live() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_daggerheart_dnd_live ON public.session_live_characters;
CREATE TRIGGER block_daggerheart_dnd_live
  BEFORE INSERT OR UPDATE ON public.session_live_characters
  FOR EACH ROW EXECUTE FUNCTION public.block_daggerheart_dnd_live();

COMMIT;
