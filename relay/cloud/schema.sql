BEGIN;
CREATE TABLE IF NOT EXISTS public.muse_office_relay (
  id text PRIMARY KEY,
  revision integer NOT NULL DEFAULT 0,
  state jsonb NOT NULL
);
ALTER TABLE public.muse_office_relay ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.muse_office_relay FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.muse_office_relay TO service_role;
COMMIT;
