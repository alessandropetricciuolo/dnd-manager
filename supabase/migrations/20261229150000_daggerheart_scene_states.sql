-- CAM-06, GM-01, PG-05: stato della Regia Daggerheart, uno per sessione, letto e scritto solo dal server.
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.dh_scene_states (
  session_id uuid PRIMARY KEY REFERENCES public.sessions(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  revision int NOT NULL DEFAULT 0,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS senza policy: anon e authenticated non vedono nulla.
ALTER TABLE public.dh_scene_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dh_scene_states FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.dh_scene_states TO service_role;

COMMIT;
