-- Additive private reservation counters only. Never store audio, transcripts or prompts.
-- Separate platform counter survives shop deletion; an uncertain attempt is never refunded.
CREATE TABLE private.style_speech_platform_daily (
 day date PRIMARY KEY,
 used integer NOT NULL CHECK (used >= 0 AND used <= 24)
);
CREATE TABLE private.style_speech_shop_daily (
 shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
 day date NOT NULL,
 used integer NOT NULL CHECK (used >= 0 AND used <= 4),
 last_started_at timestamptz NOT NULL,
 lease_id uuid,
 lease_until timestamptz,
 PRIMARY KEY (shop_id, day),
 CHECK ((lease_id IS NULL) = (lease_until IS NULL))
);
ALTER TABLE private.style_speech_platform_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.style_speech_shop_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.style_speech_platform_daily,private.style_speech_shop_daily FROM anon,authenticated;
