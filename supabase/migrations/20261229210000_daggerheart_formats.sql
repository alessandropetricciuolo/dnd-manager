-- CAM-06, CAM-01: Daggerheart per One Shot, Quest e Long (mai Torneo). Sostituisce la regola «solo One Shot»
-- della 20261228120000; il sistema di una campagna resta immutabile. Il trigger esistente non cambia.
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.enforce_campaign_game_system()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_daggerheart CONSTANT uuid := '00000000-0000-4000-8000-000000000005';
  v_type text := coalesce(NEW.type::text, '');
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.game_system_id IS DISTINCT FROM OLD.game_system_id
       AND (OLD.game_system_id = v_daggerheart OR NEW.game_system_id = v_daggerheart) THEN
      RAISE EXCEPTION 'campaign_game_system_immutable' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- La Guida del Giocatore («campagna lunga») vale solo per il formato Long.
  IF NEW.game_system_id = v_daggerheart
     AND (v_type NOT IN ('oneshot', 'quest', 'long') OR (NEW.is_long_campaign IS TRUE AND v_type <> 'long')) THEN
    RAISE EXCEPTION 'daggerheart_format_not_allowed' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_campaign_game_system() FROM PUBLIC, anon, authenticated;

COMMIT;
