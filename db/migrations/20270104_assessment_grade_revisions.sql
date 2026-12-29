BEGIN;
ALTER TABLE private.academy_assessment_results
 ADD COLUMN IF NOT EXISTS correction_requested_at timestamptz,
 ADD COLUMN IF NOT EXISTS correction_note text;
CREATE TABLE private.academy_grade_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 assessment_id uuid NOT NULL,
 trainee_id uuid NOT NULL,
 score numeric NOT NULL,
 feedback text,
 graded_by uuid,
 graded_at timestamptz NOT NULL,
 correction_note text NOT NULL,
 returned_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (assessment_id,trainee_id) REFERENCES private.academy_assessment_results(assessment_id,trainee_id) ON DELETE CASCADE
);
REVOKE ALL ON private.academy_grade_revisions FROM public;
COMMIT;
