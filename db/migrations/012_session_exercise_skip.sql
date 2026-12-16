-- Live-session exercise skip / swap metadata
ALTER TABLE workout_exercises
  ADD COLUMN IF NOT EXISTS skipped_at timestamptz,
  ADD COLUMN IF NOT EXISTS skip_reason text,
  ADD COLUMN IF NOT EXISTS replaced_by_exercise_id uuid REFERENCES exercises(id);

CREATE INDEX IF NOT EXISTS workout_exercises_skipped_idx
  ON workout_exercises (workout_id)
  WHERE skipped_at IS NOT NULL;
