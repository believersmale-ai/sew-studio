-- Internal governance records only. No personal customer records, raw incidents,
-- secrets or certificate documents. Registration is unverified until reviewed.
CREATE TABLE private.compliance_records (
 kind text NOT NULL CHECK (kind IN ('registration','vendor','checklist','incident')),
 record_key text NOT NULL CHECK (record_key ~ '^[a-z0-9_-]{1,64}$'),
 value jsonb NOT NULL CHECK (jsonb_typeof(value)='object' AND octet_length(value::text)<=4000),
 revision integer NOT NULL CHECK(revision>=1),
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid NOT NULL,
 PRIMARY KEY(kind,record_key)
);
CREATE TABLE private.compliance_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 actor_id uuid,
 category text NOT NULL CHECK(category IN ('governance','security-admin')),
 action text NOT NULL CHECK(action ~ '^[a-z0-9_.-]{1,64}$'),
 record_ref text NOT NULL CHECK(length(record_ref) BETWEEN 1 AND 80),
 revision integer CHECK(revision>=1),
 source_event uuid UNIQUE
);
CREATE INDEX compliance_audit_latest ON private.compliance_audit(occurred_at DESC,id DESC);
ALTER TABLE private.compliance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.compliance_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.compliance_records,private.compliance_audit FROM PUBLIC,anon,authenticated;
CREATE FUNCTION private.compliance_audit_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Compliance audit is append-only'; END;
$$;
CREATE TRIGGER compliance_audit_no_changes BEFORE UPDATE OR DELETE OR TRUNCATE ON private.compliance_audit
 FOR EACH STATEMENT EXECUTE FUNCTION private.compliance_audit_append_only();
-- Capture only allowlisted security-event metadata from existing admin audit rows,
-- not their details (which can contain emails/identifiers). No historical backfill
-- presented as new evidence. Existing non-audited changes are not magically covered.
CREATE FUNCTION private.copy_compliance_security_event() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.entity IN ('admin_team','admin_security','integration_settings','role_access','platform_settings','menu_settings','platform_release','studio','studio_account')
    AND NEW.action ~ '^[a-z0-9_.-]{1,64}$'
 THEN INSERT INTO private.compliance_audit(actor_id,category,action,record_ref,source_event)
      VALUES(NEW.admin_id,'security-admin',NEW.action,NEW.entity,NEW.id);
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.copy_compliance_security_event() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER compliance_security_events AFTER INSERT ON public.system_platform_audit_log
 FOR EACH ROW EXECUTE FUNCTION private.copy_compliance_security_event();
