-- Phase 4: ordered training rotations and a current step for "what today".

CREATE TYPE modified_workout_rule AS ENUM ('advance', 'repeat');

CREATE TABLE training_rotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  frequency_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  modified_workout_rule modified_workout_rule NOT NULL DEFAULT 'advance',
  current_position smallint NOT NULL DEFAULT 1 CHECK (current_position >= 1),
  cycle_count integer NOT NULL DEFAULT 0 CHECK (cycle_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE INDEX training_rotations_user_id_idx ON training_rotations (user_id);
CREATE UNIQUE INDEX training_rotations_one_active_idx
  ON training_rotations (user_id)
  WHERE is_active;

CREATE TABLE training_rotation_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  rotation_id uuid NOT NULL REFERENCES training_rotations(id) ON DELETE CASCADE,
  template_id uuid NOT NULL REFERENCES workout_templates(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position >= 1),
  weekday smallint CHECK (weekday IS NULL OR (weekday BETWEEN 0 AND 6)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rotation_id, position)
);
CREATE INDEX training_rotation_steps_user_id_idx ON training_rotation_steps (user_id);
CREATE INDEX training_rotation_steps_rotation_id_idx ON training_rotation_steps (rotation_id);
CREATE INDEX training_rotation_steps_template_id_idx ON training_rotation_steps (template_id);
