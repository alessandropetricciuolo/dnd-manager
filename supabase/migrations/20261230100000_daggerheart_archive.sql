-- CAM-06, GM-01: archivio del GM di avversari e ambienti Daggerheart, comune alle campagne, solo lato server.
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.dh_archive_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('adversary', 'environment')),
  name text NOT NULL,
  data jsonb NOT NULL,
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS senza policy: anon e authenticated non vedono nulla.
ALTER TABLE public.dh_archive_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dh_archive_entries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.dh_archive_entries TO service_role;

COMMIT;
