-- Operational alerts default on; owner opt-outs persist across account changes.
-- Existing positive preferences are left untouched. No messages are dispatched by this migration.
CREATE TABLE public.studio_daily_digest_opt_outs (
  shop_id uuid PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('legacy_off','owner_off')),
  disabled_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.studio_daily_digest_opt_outs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_daily_digest_opt_outs FROM anon, authenticated;
