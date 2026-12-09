BEGIN;
CREATE TABLE private.academy_certificate_branding (
 program_id uuid PRIMARY KEY REFERENCES public.training_programs(id) ON DELETE CASCADE,
 assets jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(assets)='array' AND jsonb_array_length(assets)<=6),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.academy_certificates ADD COLUMN branding_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE FUNCTION private.snapshot_academy_certificate_branding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT coalesce((SELECT assets FROM private.academy_certificate_branding WHERE program_id=NEW.program_id),'[]'::jsonb) INTO NEW.branding_snapshot;
 RETURN NEW;
END;
$$;
CREATE TRIGGER academy_certificate_branding_snapshot BEFORE INSERT ON private.academy_certificates FOR EACH ROW EXECUTE FUNCTION private.snapshot_academy_certificate_branding();
REVOKE ALL ON private.academy_certificate_branding FROM public;
COMMIT;
