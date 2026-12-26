-- Separate registration-anniversary sketch windows; the original lifetime
-- ledger remains intact for rollback and concurrent older releases. No customer
-- data, prompt, credential or provider payload is stored.
BEGIN;
SELECT pg_advisory_xact_lock(87312036);
CREATE TABLE IF NOT EXISTS private.style_assist_trial_image_usage (
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  window_no smallint NOT NULL CHECK (window_no BETWEEN 1 AND 3),
  used integer NOT NULL CHECK (used >= 0),
  PRIMARY KEY (shop_id,window_no)
);
ALTER TABLE private.style_assist_trial_image_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.style_assist_trial_image_usage FROM anon,authenticated;

-- Historical lifetime counters did not record per-attempt timestamps.
-- Conservatively assign ALL legacy attempts to the active window at rollout,
-- clamping past registrations to window 3 and future ones to window 1.
-- No sketch is refunded or recredited. A later older-container attempt is
-- reconciled before reservation in the application under the same lock.
WITH rollout AS (SELECT clock_timestamp() AT TIME ZONE 'UTC' AS at_utc)
INSERT INTO private.style_assist_trial_image_usage(shop_id,window_no,used)
SELECT u.shop_id,
  CASE WHEN rollout.at_utc < (s.created_at AT TIME ZONE 'UTC') + interval '1 month' THEN 1
       WHEN rollout.at_utc < (s.created_at AT TIME ZONE 'UTC') + interval '2 months' THEN 2
       ELSE 3 END,
  u.used
FROM private.style_assist_trial_usage u
JOIN public.shops s ON s.id=u.shop_id
CROSS JOIN rollout
WHERE u.kind='image' AND u.used>0
ON CONFLICT(shop_id,window_no) DO NOTHING;
COMMIT;
