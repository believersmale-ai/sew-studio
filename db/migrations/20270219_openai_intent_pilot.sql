-- Counters only, no commands, transcripts, provider response, credentials or clients.
-- Budget is a singleton lifetime pilot ledger. Project change, shop removal, flag toggle
-- or UTC/day/month rollover cannot reset it; no automatic refunds.
CREATE TABLE private.openai_intent_pilot_usage (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 reserved_cents integer NOT NULL CHECK(reserved_cents BETWEEN 0 AND 500)
);
CREATE TABLE private.openai_intent_platform_daily (
 day date PRIMARY KEY, used integer NOT NULL CHECK(used BETWEEN 0 AND 50)
);
CREATE TABLE private.openai_intent_shop_daily (
 shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
 day date NOT NULL, used integer NOT NULL CHECK(used BETWEEN 0 AND 10),
 last_started_at timestamptz NOT NULL, lease_id uuid, lease_until timestamptz,
 PRIMARY KEY(shop_id,day),CHECK((lease_id IS NULL)=(lease_until IS NULL))
);
ALTER TABLE private.openai_intent_pilot_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.openai_intent_platform_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.openai_intent_shop_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.openai_intent_pilot_usage,private.openai_intent_platform_daily,private.openai_intent_shop_daily FROM anon,authenticated;
