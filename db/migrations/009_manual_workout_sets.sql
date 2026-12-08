-- Manual workouts can log sets without an import line.
ALTER TABLE workout_sets
  ALTER COLUMN raw_import_line_id DROP NOT NULL;
