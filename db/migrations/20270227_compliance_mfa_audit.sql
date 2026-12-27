-- Upgrade-only amendment: 20270223 may already be recorded in schema_migrations.
-- Do not rewrite prior applied migrations. Capture newly supported optional MFA
-- source event metadata without secrets or event details.
CREATE OR REPLACE FUNCTION private.copy_compliance_security_event() RETURNS trigger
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
