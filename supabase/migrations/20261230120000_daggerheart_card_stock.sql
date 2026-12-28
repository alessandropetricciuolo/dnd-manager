-- CAM-06, PG-01: copie possedute di ogni carta fisica, inserite dal GM (senza riga vale 1).
-- Lette e scritte solo dal server.
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.dh_card_stock (
  gm_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_key text NOT NULL CHECK (length(card_key) BETWEEN 1 AND 200),
  owned int NOT NULL CHECK (owned BETWEEN 0 AND 99),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gm_id, card_key)
);

-- RLS senza policy: anon e authenticated non vedono nulla.
ALTER TABLE public.dh_card_stock ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dh_card_stock FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.dh_card_stock TO service_role;

COMMIT;
