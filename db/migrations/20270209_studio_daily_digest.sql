-- Disabled by default: no opt-ins are created by this migration.
CREATE TABLE public.studio_daily_digest_preferences (
  shop_id uuid PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_email text NOT NULL,
  enabled_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.studio_daily_digest_deliveries (
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  digest_day date NOT NULL,
  state text NOT NULL CHECK (state IN ('dispatching','accepted','retryable','failed','unconfirmed','suppressed')),
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 3),
  attempted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, digest_day)
);
CREATE INDEX studio_daily_digest_deliveries_day_idx ON public.studio_daily_digest_deliveries(digest_day);
ALTER TABLE public.studio_daily_digest_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studio_daily_digest_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_daily_digest_preferences, public.studio_daily_digest_deliveries FROM anon, authenticated;
