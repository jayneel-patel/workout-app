-- Phase 6: daily metrics, meals, and body measurements.
-- Missing values stay NULL. A blank field is not stored as zero.

CREATE TYPE metric_source AS ENUM ('manual', 'myfitnesspal', 'apple_health');
CREATE TYPE measurement_site AS ENUM ('waist', 'chest', 'hips', 'arm', 'thigh', 'neck', 'other');

CREATE TABLE daily_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  metric_date date NOT NULL,
  morning_weight numeric(5,1),
  calories int,
  protein_g numeric(6,1),
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  sleep_minutes int,
  steps int,
  cardio_minutes int,
  notes text,
  source metric_source NOT NULL DEFAULT 'manual',
  import_batch_id uuid REFERENCES import_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, metric_date)
);
CREATE INDEX daily_metrics_user_id_idx ON daily_metrics (user_id);

CREATE TABLE body_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  measured_on date NOT NULL,
  site measurement_site NOT NULL,
  value_cm numeric(5,1) NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX body_measurements_user_date_idx ON body_measurements (user_id, measured_on DESC);

CREATE TABLE meals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  meal_date date NOT NULL,
  eaten_at timestamptz,
  meal_name text,
  calories int,
  protein_g numeric(6,1),
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  source metric_source NOT NULL DEFAULT 'manual',
  import_batch_id uuid REFERENCES import_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meals_user_date_idx ON meals (user_id, meal_date DESC);

CREATE TABLE meal_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  food_name text NOT NULL,
  quantity numeric(8,2),
  unit text,
  calories int,
  protein_g numeric(6,1),
  carbs_g numeric(6,1),
  fat_g numeric(6,1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX meal_items_meal_id_idx ON meal_items (meal_id);
CREATE INDEX meal_items_user_id_idx ON meal_items (user_id);
