-- Phase 3 kickoff: workout templates + planned/skipped session statuses

ALTER TYPE workout_status ADD VALUE IF NOT EXISTS 'planned';
ALTER TYPE workout_status ADD VALUE IF NOT EXISTS 'skipped';

ALTER TYPE workout_source ADD VALUE IF NOT EXISTS 'template';

CREATE TABLE workout_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  muscle_groups muscle_group[] NOT NULL DEFAULT '{}',
  notes text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE INDEX workout_templates_user_id_idx ON workout_templates (user_id);

CREATE TABLE workout_template_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  variant_id uuid REFERENCES exercise_variants(id),
  position smallint NOT NULL CHECK (position >= 1),
  default_sets smallint CHECK (default_sets IS NULL OR default_sets >= 1),
  target_reps_min smallint CHECK (target_reps_min IS NULL OR target_reps_min >= 0),
  target_reps_max smallint CHECK (target_reps_max IS NULL OR target_reps_max >= 0),
  rest_seconds int CHECK (rest_seconds IS NULL OR rest_seconds >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (template_id, position),
  CONSTRAINT workout_template_exercises_reps_chk CHECK (
    target_reps_min IS NULL OR target_reps_max IS NULL OR target_reps_min <= target_reps_max
  )
);
CREATE INDEX workout_template_exercises_template_id_idx ON workout_template_exercises (template_id);
CREATE INDEX workout_template_exercises_exercise_id_idx ON workout_template_exercises (exercise_id);

ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES workout_templates(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS workouts_template_id_idx ON workouts (template_id);
CREATE INDEX IF NOT EXISTS workouts_user_status_idx ON workouts (user_id, status);
