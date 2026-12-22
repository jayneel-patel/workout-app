-- Phase 5: session feedback, lift goals, and per-exercise weight steps.

CREATE TYPE feedback_difficulty AS ENUM (
  'easy', 'moderate', 'hard', 'extremely_difficult', 'failed_prescribed_reps'
);
CREATE TYPE pain_level AS ENUM ('none', 'minor_discomfort', 'significant_pain');
CREATE TYPE goal_type AS ENUM ('lift_weight', 'lift_reps');
CREATE TYPE goal_status AS ENUM ('active', 'achieved', 'paused', 'abandoned');
CREATE TYPE goal_unit AS ENUM ('lb', 'kg', 'reps');

CREATE TABLE workout_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  workout_id uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  difficulty feedback_difficulty,
  session_rpe numeric(3,1) CHECK (session_rpe IS NULL OR (session_rpe >= 1 AND session_rpe <= 10)),
  fatigue smallint CHECK (fatigue IS NULL OR (fatigue >= 1 AND fatigue <= 5)),
  pain_level pain_level,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workout_id)
);
CREATE INDEX workout_feedback_user_id_idx ON workout_feedback (user_id);

CREATE TABLE exercise_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  workout_exercise_id uuid NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  difficulty feedback_difficulty,
  session_rpe numeric(3,1) CHECK (session_rpe IS NULL OR (session_rpe >= 1 AND session_rpe <= 10)),
  pain_level pain_level,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workout_exercise_id)
);
CREATE INDEX exercise_feedback_user_id_idx ON exercise_feedback (user_id);

CREATE TABLE fitness_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  goal_type goal_type NOT NULL,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  variant_id uuid REFERENCES exercise_variants(id),
  target_value numeric NOT NULL CHECK (target_value > 0),
  target_unit goal_unit NOT NULL,
  target_reps smallint CHECK (target_reps IS NULL OR target_reps >= 1),
  start_value numeric,
  target_date date,
  status goal_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fitness_goals_user_id_idx ON fitness_goals (user_id);
CREATE INDEX fitness_goals_exercise_id_idx ON fitness_goals (exercise_id);
