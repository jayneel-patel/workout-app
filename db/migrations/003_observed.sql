-- Observed workouts / sets / cardio

CREATE TABLE workouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  performed_on date NOT NULL,
  session_ordinal smallint NOT NULL DEFAULT 1 CHECK (session_ordinal >= 1),
  date_certainty date_certainty NOT NULL,
  original_date_text text NOT NULL,
  weekday_noted smallint CHECK (weekday_noted IS NULL OR (weekday_noted BETWEEN 0 AND 6)),
  title_raw text,
  title_muscle_groups muscle_group[],
  gym_id uuid REFERENCES gyms(id),
  location_raw text[],
  started_at timestamptz,
  duration_minutes int CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  status workout_status NOT NULL DEFAULT 'historical_unclassified',
  counts_toward_rotation boolean,
  notes text,
  source workout_source NOT NULL,
  import_batch_id uuid REFERENCES import_batches(id),
  raw_import_record_id uuid REFERENCES raw_import_records(id),
  content_fingerprint char(64),
  review_state review_state_obs NOT NULL DEFAULT 'auto_accepted',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, performed_on, session_ordinal),
  CONSTRAINT workouts_import_provenance_chk CHECK (
    source <> 'import' OR (import_batch_id IS NOT NULL AND raw_import_record_id IS NOT NULL)
  )
);
CREATE INDEX workouts_user_id_idx ON workouts (user_id);
CREATE INDEX workouts_user_date_idx ON workouts (user_id, performed_on);
CREATE INDEX workouts_batch_idx ON workouts (import_batch_id);

ALTER TABLE raw_import_records
  ADD CONSTRAINT raw_import_records_workout_id_fkey
  FOREIGN KEY (workout_id) REFERENCES workouts(id);

CREATE TABLE workout_exercises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id uuid NOT NULL REFERENCES exercises(id),
  variant_id uuid REFERENCES exercise_variants(id),
  exercise_order smallint NOT NULL CHECK (exercise_order >= 1),
  original_label text NOT NULL,
  qualifiers text[] NOT NULL DEFAULT '{}',
  setup_notes jsonb NOT NULL DEFAULT '[]'::jsonb,
  resolution exercise_resolution NOT NULL,
  alias_id uuid REFERENCES exercise_aliases(id),
  implicit_name boolean NOT NULL DEFAULT false,
  gym_id uuid REFERENCES gyms(id),
  notes text,
  superset_group_id uuid,
  source_line_start int,
  source_line_end int,
  raw_import_line_id uuid REFERENCES raw_import_lines(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workout_id, exercise_order)
);
CREATE INDEX workout_exercises_workout_id_idx ON workout_exercises (workout_id);
CREATE INDEX workout_exercises_exercise_id_idx ON workout_exercises (exercise_id);

CREATE TABLE workout_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_exercise_id uuid NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  set_number smallint NOT NULL CHECK (set_number >= 1),
  segment_index smallint NOT NULL CHECK (segment_index >= 1),
  drop_segment smallint CHECK (drop_segment IS NULL OR drop_segment >= 1),
  segment_kind segment_kind NOT NULL,
  resolution segment_resolution,
  set_type set_type NOT NULL,
  weight_logged numeric(7,2) CHECK (weight_logged IS NULL OR weight_logged >= 0),
  weight_kind weight_kind NOT NULL,
  weight_unit weight_unit NOT NULL DEFAULT 'unresolved',
  weight_basis weight_basis NOT NULL DEFAULT 'unresolved',
  reps numeric(5,1) CHECK (reps IS NULL OR reps >= 0),
  side side,
  duration_seconds int CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  grip grip,
  is_failure boolean NOT NULL DEFAULT false,
  rpe numeric(3,1) CHECK (rpe IS NULL OR (rpe >= 1 AND rpe <= 10)),
  rir numeric(3,1) CHECK (rir IS NULL OR rir >= 0),
  tags text[] NOT NULL DEFAULT '{}',
  annotations text[] NOT NULL DEFAULT '{}',
  notes text[] NOT NULL DEFAULT '{}',
  raw_set_text text NOT NULL,
  raw_segment_text text NOT NULL,
  source_line int NOT NULL CHECK (source_line >= 1),
  raw_import_line_id uuid NOT NULL REFERENCES raw_import_lines(id),
  expanded_from_shorthand boolean NOT NULL DEFAULT false,
  parse_issue_codes text[] NOT NULL DEFAULT '{}',
  review_state review_state_obs NOT NULL DEFAULT 'auto_accepted',
  excluded_from_strength boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workout_exercise_id, set_number, segment_index),
  CONSTRAINT workout_sets_bodyweight_weight_chk CHECK (
    weight_kind <> 'bodyweight' OR weight_logged IS NULL
  ),
  CONSTRAINT workout_sets_drop_segment_chk CHECK (
    segment_kind <> 'drop' OR drop_segment IS NOT NULL
  )
);
CREATE INDEX workout_sets_exercise_id_idx ON workout_sets (workout_exercise_id);
CREATE INDEX workout_sets_raw_line_idx ON workout_sets (raw_import_line_id);

ALTER TABLE raw_import_lines
  ADD CONSTRAINT raw_import_lines_committed_set_id_fkey
  FOREIGN KEY (committed_set_id) REFERENCES workout_sets(id);

ALTER TABLE raw_import_lines
  ADD CONSTRAINT raw_import_lines_committed_workout_exercise_id_fkey
  FOREIGN KEY (committed_workout_exercise_id) REFERENCES workout_exercises(id);

CREATE TABLE cardio_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  workout_exercise_id uuid REFERENCES workout_exercises(id) ON DELETE SET NULL,
  activity text NOT NULL,
  bout_index smallint NOT NULL CHECK (bout_index >= 1),
  incline_setting numeric(4,1),
  speed_setting numeric(4,1),
  speed_unit speed_unit NOT NULL DEFAULT 'unknown',
  duration_minutes numeric(6,1) CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  distance_miles numeric(5,2) CHECK (distance_miles IS NULL OR distance_miles >= 0),
  is_total_summary boolean NOT NULL DEFAULT false,
  details_logged boolean NOT NULL DEFAULT true,
  raw_text text[] NOT NULL DEFAULT '{}',
  source_lines int[] NOT NULL DEFAULT '{}',
  raw_import_line_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workout_id, bout_index, is_total_summary, activity)
);
CREATE INDEX cardio_entries_workout_id_idx ON cardio_entries (workout_id);

ALTER TABLE raw_import_lines
  ADD CONSTRAINT raw_import_lines_committed_cardio_id_fkey
  FOREIGN KEY (committed_cardio_id) REFERENCES cardio_entries(id);
