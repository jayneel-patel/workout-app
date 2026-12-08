-- Structured setup attributes on variants (one base exercise, many filterable setups)

ALTER TABLE exercise_variants
  ADD COLUMN IF NOT EXISTS implement text,
  ADD COLUMN IF NOT EXISTS angle text,
  ADD COLUMN IF NOT EXISTS attachment text,
  ADD COLUMN IF NOT EXISTS stance text,
  ADD COLUMN IF NOT EXISTS grip text,
  ADD COLUMN IF NOT EXISTS unilateral boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS station text;

CREATE INDEX IF NOT EXISTS exercise_variants_implement_idx
  ON exercise_variants (exercise_id, implement);
CREATE INDEX IF NOT EXISTS exercise_variants_angle_idx
  ON exercise_variants (exercise_id, angle);
CREATE INDEX IF NOT EXISTS exercise_variants_attachment_idx
  ON exercise_variants (exercise_id, attachment);
