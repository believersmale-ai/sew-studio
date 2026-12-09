ALTER TABLE private.academy_assessments
  ADD COLUMN IF NOT EXISTS opens_at timestamptz,
  ADD COLUMN IF NOT EXISTS closes_at timestamptz;

ALTER TABLE private.academy_assessments
  ADD CONSTRAINT academy_assessment_schedule_order
  CHECK (opens_at IS NULL OR closes_at IS NULL OR opens_at < closes_at);
