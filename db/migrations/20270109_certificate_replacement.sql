BEGIN;
ALTER TABLE private.academy_certificates ADD COLUMN replaces_certificate_id uuid REFERENCES private.academy_certificates(id) ON DELETE RESTRICT;
ALTER TABLE private.academy_certificates ADD COLUMN replacement_reason text;
ALTER TABLE private.academy_certificates ADD CONSTRAINT academy_certificate_replacement_details CHECK ((replaces_certificate_id IS NULL AND replacement_reason IS NULL) OR (replaces_certificate_id IS NOT NULL AND replaces_certificate_id<>id AND replacement_reason IS NOT NULL AND length(trim(replacement_reason))>0));
CREATE UNIQUE INDEX academy_certificate_one_replacement ON private.academy_certificates(replaces_certificate_id) WHERE replaces_certificate_id IS NOT NULL;
COMMIT;
