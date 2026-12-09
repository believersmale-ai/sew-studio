BEGIN;
CREATE TABLE private.academy_certification_policies (
 program_id uuid PRIMARY KEY REFERENCES public.training_programs(id) ON DELETE CASCADE,
 passing_percent numeric(5,2) NOT NULL CHECK (passing_percent BETWEEN 0 AND 100),
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE private.academy_certificates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 verification_code uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 program_id uuid NOT NULL REFERENCES public.training_programs(id) ON DELETE RESTRICT,
 trainee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT now(),
 recipient_name text NOT NULL,
 programme_title text NOT NULL,
 revoked_at timestamptz,
 revoked_by uuid,
 revocation_reason text,
 CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(trim(revocation_reason))>0 AND revocation_reason IS NOT NULL))
);
CREATE UNIQUE INDEX academy_one_active_certificate ON private.academy_certificates(program_id,trainee_id) WHERE revoked_at IS NULL;
REVOKE ALL ON private.academy_certification_policies,private.academy_certificates FROM public;
COMMIT;
