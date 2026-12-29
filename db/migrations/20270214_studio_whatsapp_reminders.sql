-- Additive, default off. Neither migration nor registration opts anyone into WhatsApp.
CREATE TABLE private.studio_whatsapp_reminders (
  shop_id uuid PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  consent_email text NOT NULL,
  consent_version text NOT NULL DEFAULT 'studio-alert-v1',
  phone text NOT NULL CHECK (phone ~ '^[1-9][0-9]{7,14}$'),
  challenge_hash text UNIQUE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  verified_at timestamptz,
  CHECK ((verified_at IS NULL AND challenge_hash IS NOT NULL AND expires_at IS NOT NULL)
      OR (verified_at IS NOT NULL AND challenge_hash IS NULL AND expires_at IS NULL))
);
CREATE UNIQUE INDEX studio_whatsapp_verified_phone ON private.studio_whatsapp_reminders(phone) WHERE verified_at IS NOT NULL;
CREATE TABLE private.studio_whatsapp_deliveries (
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  digest_day date NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL CHECK (state IN ('dispatching','accepted','delivered','read','failed','unconfirmed','suppressed')),
  provider_id text UNIQUE,
  PRIMARY KEY (shop_id, digest_day)
);
CREATE INDEX studio_whatsapp_deliveries_day_idx ON private.studio_whatsapp_deliveries(digest_day);
ALTER TABLE private.studio_whatsapp_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.studio_whatsapp_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.studio_whatsapp_reminders, private.studio_whatsapp_deliveries FROM anon, authenticated;
