-- One private reminder receipt per studio, not a billing or entitlement record.
-- Cascade on studio removal; no personal identifiers, plan changes, or history.
BEGIN;
CREATE TABLE IF NOT EXISTS private.studio_trial_reminders (
  shop_id uuid PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  shown_on date NOT NULL
);
ALTER TABLE private.studio_trial_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.studio_trial_reminders FROM PUBLIC, anon, authenticated;
COMMIT;
