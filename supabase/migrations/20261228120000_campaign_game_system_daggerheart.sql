-- CAM-06: sistema di gioco delle campagne e isolamento delle One Shot Daggerheart.
-- game_systems e campaigns.game_system_id esistono già in produzione (mai versionati):
-- qui vengono creati solo se mancano, senza alterare oggetti esistenti.
BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('public.game_systems') IS NULL THEN
    CREATE TABLE public.game_systems (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      slug text NOT NULL UNIQUE,
      description text,
      is_official_preset boolean NOT NULL DEFAULT false,
      is_custom boolean NOT NULL DEFAULT false,
      created_by_user_id uuid REFERENCES public.profiles(id),
      config jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CHECK (
        (is_custom = false AND created_by_user_id IS NULL)
        OR (is_custom = true AND created_by_user_id IS NOT NULL)
      )
    );
    ALTER TABLE public.game_systems ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Official game systems are readable"
      ON public.game_systems FOR SELECT TO anon, authenticated
      USING (is_official_preset);
    REVOKE ALL ON public.game_systems FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON public.game_systems TO anon, authenticated;
    GRANT ALL ON public.game_systems TO service_role;
  END IF;
END;
$$;

INSERT INTO public.game_systems (id, name, slug, is_official_preset, is_custom, config, created_at, updated_at)
VALUES
  ('00000000-0000-4000-8000-000000000001', 'D&D 5e', 'dnd5e', true, false, '{}'::jsonb, now(), now()),
  ('00000000-0000-4000-8000-000000000005', 'Daggerheart', 'daggerheart', true, false, '{}'::jsonb, now(), now())
ON CONFLICT DO NOTHING;

-- Le regole sotto riconoscono Daggerheart dall'id: meglio fermarsi che lasciarle inattive.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.game_systems
    WHERE id = '00000000-0000-4000-8000-000000000005' AND slug = 'daggerheart'
  ) THEN
    RAISE EXCEPTION 'daggerheart_game_system_id_mismatch';
  END IF;
END;
$$;

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS game_system_id uuid NOT NULL
  DEFAULT '00000000-0000-4000-8000-000000000001'
  REFERENCES public.game_systems(id) ON DELETE RESTRICT;

-- SECURITY DEFINER: la RLS del chiamante non deve poter nascondere la campagna e aggirare il blocco.
CREATE OR REPLACE FUNCTION public.enforce_campaign_game_system()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_daggerheart CONSTANT uuid := '00000000-0000-4000-8000-000000000005';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.game_system_id IS DISTINCT FROM OLD.game_system_id
       AND (OLD.game_system_id = v_daggerheart OR NEW.game_system_id = v_daggerheart) THEN
      RAISE EXCEPTION 'campaign_game_system_immutable' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.game_system_id = v_daggerheart
     AND (NEW.type IS DISTINCT FROM 'oneshot' OR NEW.is_long_campaign IS TRUE) THEN
    RAISE EXCEPTION 'daggerheart_oneshot_only' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.block_daggerheart_dnd_character()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.campaigns
    WHERE id = NEW.campaign_id
      AND game_system_id = '00000000-0000-4000-8000-000000000005'
  ) THEN
    RAISE EXCEPTION 'daggerheart_dnd_character_blocked' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_campaign_game_system() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.block_daggerheart_dnd_character() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_campaign_game_system ON public.campaigns;
CREATE TRIGGER enforce_campaign_game_system
  BEFORE INSERT OR UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.enforce_campaign_game_system();

DROP TRIGGER IF EXISTS block_daggerheart_dnd_character ON public.campaign_characters;
CREATE TRIGGER block_daggerheart_dnd_character
  BEFORE INSERT OR UPDATE OF campaign_id ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.block_daggerheart_dnd_character();

COMMIT;
