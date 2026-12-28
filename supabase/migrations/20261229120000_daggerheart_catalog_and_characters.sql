-- CAM-06, PG-01: catalogo Daggerheart leggibile solo dal server e personaggi nel formato del loro tavolo.
-- Nessun contenuto del manuale qui: le voci arrivano da scripts/import-daggerheart-catalog.ts.
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.dh_catalog_entries (
  version text NOT NULL,
  kind text NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  page int NOT NULL,
  data jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (version, kind, slug)
);

-- RLS senza policy: anon e authenticated non vedono nulla.
ALTER TABLE public.dh_catalog_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dh_catalog_entries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.dh_catalog_entries TO service_role;

-- Sostituisce il blocco del passo A: su campagna Daggerheart solo PG in formato Daggerheart, altrove mai.
-- SECURITY DEFINER: la RLS del chiamante non deve poter nascondere la campagna e aggirare il blocco.
CREATE OR REPLACE FUNCTION public.block_daggerheart_dnd_character()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_daggerheart_campaign boolean := EXISTS (
    SELECT 1 FROM public.campaigns
    WHERE id = NEW.campaign_id
      AND game_system_id = '00000000-0000-4000-8000-000000000005'
  );
  v_daggerheart_sheet boolean := coalesce(NEW.rules_snapshot ->> 'system' = 'daggerheart', false);
BEGIN
  IF v_daggerheart_campaign AND NOT v_daggerheart_sheet THEN
    RAISE EXCEPTION 'daggerheart_dnd_character_blocked' USING ERRCODE = '23514';
  END IF;
  IF v_daggerheart_sheet AND NOT v_daggerheart_campaign THEN
    RAISE EXCEPTION 'daggerheart_character_wrong_campaign' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_daggerheart_dnd_character() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS block_daggerheart_dnd_character ON public.campaign_characters;
CREATE TRIGGER block_daggerheart_dnd_character
  BEFORE INSERT OR UPDATE OF campaign_id, rules_snapshot ON public.campaign_characters
  FOR EACH ROW EXECUTE FUNCTION public.block_daggerheart_dnd_character();

COMMIT;
