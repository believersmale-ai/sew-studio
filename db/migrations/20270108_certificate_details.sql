BEGIN;
ALTER TABLE private.academy_certificate_branding ADD COLUMN award_details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(award_details)='object');
ALTER TABLE private.academy_certificates ADD COLUMN award_details_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE OR REPLACE FUNCTION private.snapshot_academy_certificate_branding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT coalesce((SELECT assets FROM private.academy_certificate_branding WHERE program_id=NEW.program_id),'[]'::jsonb),
 coalesce((SELECT award_details FROM private.academy_certificate_branding WHERE program_id=NEW.program_id),'{}'::jsonb)
 INTO NEW.branding_snapshot,NEW.award_details_snapshot;
 RETURN NEW;
END;
$$;
COMMIT;
