BEGIN;
ALTER TABLE private.academy_assessments
 ADD COLUMN IF NOT EXISTS requires_moderation boolean NOT NULL DEFAULT false;
ALTER TABLE private.academy_assessment_results
 ADD COLUMN IF NOT EXISTS moderated_at timestamptz,
 ADD COLUMN IF NOT EXISTS moderation_note text,
 ADD COLUMN IF NOT EXISTS published_at timestamptz;
UPDATE private.academy_assessment_results SET published_at=graded_at
 WHERE graded_at IS NOT NULL AND published_at IS NULL;
COMMIT;
