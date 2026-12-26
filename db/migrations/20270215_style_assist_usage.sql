-- Only counters, never customer data, prompts or provider secrets.
-- The provider call is attempted only after both reservations commit.
CREATE TABLE private.style_assist_trial_usage (
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('text','image')),
  used integer NOT NULL CHECK (used >= 0),
  PRIMARY KEY (shop_id, kind)
);
CREATE TABLE private.style_assist_paid_usage (
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  month date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text','image')),
  used integer NOT NULL CHECK (used >= 0),
  PRIMARY KEY (shop_id, month, kind)
);
-- Deliberately separate from per-shop rows; deletion of a shop cannot refund
-- platform-wide spend or make the monthly cap available again.
CREATE TABLE private.style_assist_platform_usage (
  month date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text','image')),
  used integer NOT NULL CHECK (used >= 0),
  PRIMARY KEY (month, kind)
);
ALTER TABLE private.style_assist_trial_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.style_assist_paid_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.style_assist_platform_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.style_assist_trial_usage, private.style_assist_paid_usage,
  private.style_assist_platform_usage FROM anon, authenticated;

CREATE TABLE private.style_assist_platform_daily_usage (
  day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text','image')),
  used integer NOT NULL CHECK (used >= 0),
  PRIMARY KEY (day,kind)
);
ALTER TABLE private.style_assist_platform_daily_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.style_assist_platform_daily_usage FROM anon,authenticated;
