-- Users, catalog (gyms/exercises), and raw import layer
-- schema_migrations is created by scripts/db-migrate.ts before any file runs.

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE,
  email text,
  display_name text,
  birth_date date,
  height_cm numeric(5,1),
  preferred_weight_unit weight_unit_pref NOT NULL DEFAULT 'lb',
  timezone text NOT NULL DEFAULT 'America/New_York',
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_ci_idx ON users (lower(email)) WHERE email IS NOT NULL;

CREATE TABLE gyms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  notes text,
  location_text_variants text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
CREATE INDEX gyms_user_id_idx ON gyms (user_id);

CREATE TABLE exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id),
  canonical_name text NOT NULL,
  primary_muscle_group muscle_group NOT NULL DEFAULT 'unclassified',
  secondary_muscle_groups muscle_group[] NOT NULL DEFAULT '{}',
  equipment_type equipment_type NOT NULL DEFAULT 'unknown',
  category exercise_category NOT NULL DEFAULT 'other',
  is_unilateral boolean,
  default_weight_unit weight_unit,
  default_weight_basis weight_basis,
  default_increment numeric(6,2),
  instructions text,
  source exercise_source NOT NULL DEFAULT 'user',
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX exercises_builtin_name_ci_idx
  ON exercises (lower(canonical_name)) WHERE user_id IS NULL;
CREATE UNIQUE INDEX exercises_user_name_ci_idx
  ON exercises (user_id, lower(canonical_name)) WHERE user_id IS NOT NULL;
CREATE INDEX exercises_user_id_idx ON exercises (user_id);

CREATE TABLE exercise_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  name text NOT NULL,
  weight_unit weight_unit,
  weight_basis weight_basis,
  comparability_group text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exercise_id, name)
);
CREATE INDEX exercise_variants_user_id_idx ON exercise_variants (user_id);

CREATE TABLE import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  source_type import_source_type NOT NULL,
  file_name text NOT NULL,
  file_sha256 char(64) NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes >= 0),
  line_count int NOT NULL CHECK (line_count >= 0),
  has_bom boolean NOT NULL DEFAULT false,
  newline_style newline_style NOT NULL DEFAULT 'lf',
  header_text text,
  parser_name text NOT NULL,
  parser_version text NOT NULL,
  status import_batch_status NOT NULL DEFAULT 'uploaded',
  validation_status validation_status NOT NULL DEFAULT 'not_run',
  parse_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_log jsonb,
  committed_at timestamptz,
  rolled_back_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX import_batches_user_id_idx ON import_batches (user_id);
-- Same file may be re-imported after rollback; uniqueness only among non-rolled-back batches.
CREATE UNIQUE INDEX import_batches_user_sha_active_idx
  ON import_batches (user_id, file_sha256) WHERE status <> 'rolled_back';

-- Records first (workout_id FK added after workouts exist)
CREATE TABLE raw_import_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  record_kind record_kind NOT NULL,
  record_index int NOT NULL CHECK (record_index >= 0),
  start_line int NOT NULL CHECK (start_line >= 1),
  end_line int NOT NULL CHECK (end_line >= start_line),
  raw_text text NOT NULL,
  raw_text_sha256 char(64) NOT NULL,
  content_fingerprint char(64),
  parse_status parse_status NOT NULL,
  parse_issues jsonb NOT NULL DEFAULT '[]'::jsonb,
  parsed_snapshot jsonb NOT NULL,
  review_state review_state_raw NOT NULL DEFAULT 'pending',
  workout_id uuid, -- FK added in 003
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (import_batch_id, record_index)
);
CREATE INDEX raw_import_records_batch_idx ON raw_import_records (import_batch_id);

CREATE TABLE raw_import_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  line_no int NOT NULL CHECK (line_no >= 1),
  raw_text text NOT NULL,
  line_ending line_ending NOT NULL,
  line_class line_class NOT NULL,
  raw_import_record_id uuid NOT NULL REFERENCES raw_import_records(id) ON DELETE CASCADE,
  disposition line_disposition NOT NULL DEFAULT 'not_applicable',
  committed_set_id uuid, -- FK added later
  committed_cardio_id uuid,
  committed_workout_exercise_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (import_batch_id, line_no)
);
CREATE INDEX raw_import_lines_batch_idx ON raw_import_lines (import_batch_id);
CREATE INDEX raw_import_lines_record_idx ON raw_import_lines (raw_import_record_id);

CREATE TABLE exercise_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  variant_id uuid REFERENCES exercise_variants(id),
  alias_text text NOT NULL,
  normalized_alias text NOT NULL,
  source alias_source NOT NULL DEFAULT 'user',
  approved_at timestamptz NOT NULL,
  first_seen_batch_id uuid REFERENCES import_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, normalized_alias)
);
CREATE INDEX exercise_aliases_user_id_idx ON exercise_aliases (user_id);
CREATE INDEX exercise_aliases_exercise_id_idx ON exercise_aliases (exercise_id);
