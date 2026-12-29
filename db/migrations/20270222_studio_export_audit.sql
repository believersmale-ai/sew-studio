-- Metadata only. Never retain export contents, customer IDs, notes, URLs or
-- credentials. No FK cascade: preserve accountability when accounts/studios
-- are removed. Access is limited to the application service role.
BEGIN;
CREATE TABLE IF NOT EXISTS private.studio_export_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('customers','orders')),
  row_count integer NOT NULL CHECK(row_count>=0),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS studio_export_audit_shop_date_idx
  ON private.studio_export_audit(shop_id,occurred_at DESC);
ALTER TABLE private.studio_export_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.studio_export_audit FROM PUBLIC,anon,authenticated;
COMMIT;
