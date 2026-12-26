-- Customer privacy receipts are scoped per studio/customer. They record what
-- the studio attests, not a legal determination or a guarantee of consent.
-- No customer names, contact values, measurements, DOBs or evidence text copied.
CREATE TABLE private.customer_privacy_receipts (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  revision uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  customer_id uuid NOT NULL,
  shop_id uuid NOT NULL,
  actor_id uuid,
  purpose text NOT NULL CHECK(purpose IN ('notice','email_marketing','sms_marketing','whatsapp_marketing')),
  decision text NOT NULL CHECK(decision IN ('recorded','granted','withdrawn','invalidated')),
  evidence text NOT NULL CHECK(evidence IN ('customer_service_request','guardian_service_request','customer_verbal','customer_written','withdrawal_report','identity_change','contact_change')),
  notice_version text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(customer_id,shop_id) REFERENCES public.customers(id,shop_id) ON DELETE CASCADE,
  CHECK (
    (purpose='notice' AND decision='recorded' AND evidence IN ('customer_service_request','guardian_service_request') AND actor_id IS NOT NULL)
    OR (purpose<>'notice' AND decision='granted' AND evidence IN ('customer_verbal','customer_written') AND actor_id IS NOT NULL)
    OR (purpose<>'notice' AND decision='withdrawn' AND evidence='withdrawal_report' AND actor_id IS NOT NULL)
    OR (decision='invalidated' AND actor_id IS NULL AND evidence IN ('identity_change','contact_change'))
  )
);
CREATE INDEX customer_privacy_receipts_latest ON private.customer_privacy_receipts(shop_id,customer_id,purpose,sequence DESC);
ALTER TABLE private.customer_privacy_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.customer_privacy_receipts FROM PUBLIC,anon,authenticated;
REVOKE ALL ON SEQUENCE private.customer_privacy_receipts_sequence_seq FROM PUBLIC,anon,authenticated;

-- The old contact or an apparent identity correction must never transfer an
-- affirmative marketing decision to a new recipient. Revocations remain even
-- if a contact is removed and later restored. Nothing is sent by this trigger.
CREATE FUNCTION private.invalidate_customer_contact_privacy() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,private AS $$
BEGIN
  INSERT INTO private.customer_privacy_receipts(customer_id,shop_id,purpose,decision,evidence,notice_version)
  SELECT NEW.id,NEW.shop_id,purpose,'invalidated',
    CASE WHEN OLD.name IS DISTINCT FROM NEW.name THEN 'identity_change' ELSE 'contact_change' END,
    notice_version
  FROM (
    SELECT DISTINCT ON (purpose) purpose,decision,notice_version
    FROM private.customer_privacy_receipts
    WHERE customer_id=OLD.id AND shop_id=OLD.shop_id
    ORDER BY purpose,sequence DESC
  ) latest
  WHERE (decision='granted' OR decision='recorded')
  AND (
    OLD.name IS DISTINCT FROM NEW.name
    OR (purpose='email_marketing' AND OLD.email IS DISTINCT FROM NEW.email)
    OR (purpose='sms_marketing' AND OLD.phone IS DISTINCT FROM NEW.phone)
    OR (purpose='whatsapp_marketing' AND OLD.whatsapp IS DISTINCT FROM NEW.whatsapp)
  );
  RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION private.invalidate_customer_contact_privacy() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER invalidate_customer_contact_privacy AFTER UPDATE OF name,email,phone,whatsapp ON public.customers
FOR EACH ROW EXECUTE FUNCTION private.invalidate_customer_contact_privacy();
