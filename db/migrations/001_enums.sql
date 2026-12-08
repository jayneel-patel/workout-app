-- Phase 1 enumerations (docs/DATA_DICTIONARY.md § 5 + table-local enums)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE weight_unit_pref AS ENUM ('lb', 'kg');
CREATE TYPE weight_unit AS ENUM ('lb', 'kg', 'stack_index', 'plate_count', 'unresolved');
CREATE TYPE weight_basis AS ENUM (
  'total', 'per_hand', 'per_side', 'added_to_bodyweight',
  'bodyweight_only', 'assisted_offset', 'unresolved'
);
CREATE TYPE muscle_group AS ENUM (
  'chest', 'upper_back', 'lats', 'traps', 'lower_back',
  'front_delts', 'side_delts', 'rear_delts',
  'biceps', 'triceps', 'forearms', 'abs', 'obliques',
  'quads', 'hamstrings', 'glutes', 'calves', 'cardio', 'other', 'unclassified'
);
CREATE TYPE equipment_type AS ENUM (
  'barbell', 'ez_bar', 'dumbbell', 'cable', 'machine_stack',
  'machine_plate_loaded', 'smith_machine', 'bodyweight',
  'cardio_machine', 'other', 'unknown'
);
CREATE TYPE exercise_category AS ENUM (
  'compound', 'isolation', 'bodyweight', 'core', 'cardio', 'mobility', 'other'
);
CREATE TYPE exercise_source AS ENUM ('seed', 'import', 'user');
CREATE TYPE alias_source AS ENUM ('seed', 'import_proposal', 'user');
CREATE TYPE import_source_type AS ENUM (
  'notes_text', 'xlsx', 'csv', 'myfitnesspal_csv', 'apple_health_xml'
);
CREATE TYPE newline_style AS ENUM ('lf', 'crlf', 'mixed', 'none');
CREATE TYPE line_ending AS ENUM ('lf', 'crlf', 'cr', 'none');
CREATE TYPE import_batch_status AS ENUM (
  'uploaded', 'parsed', 'in_review', 'committed', 'failed', 'rolled_back'
);
CREATE TYPE validation_status AS ENUM (
  'not_run', 'failed', 'passed_with_explained_differences', 'passed', 'signed_off'
);
CREATE TYPE line_class AS ENUM (
  'blank', 'file_header', 'date', 'weekday', 'location', 'title',
  'exercise_name', 'set', 'cardio', 'qualifier', 'unparsed'
);
CREATE TYPE line_disposition AS ENUM (
  'not_applicable', 'committed', 'held_for_review', 'excluded_by_user', 'superseded_duplicate'
);
CREATE TYPE record_kind AS ENUM ('file_header', 'session');
CREATE TYPE parse_status AS ENUM ('clean', 'has_info', 'has_warnings', 'has_errors');
CREATE TYPE review_state_raw AS ENUM ('pending', 'reviewed', 'auto_accepted');
CREATE TYPE date_certainty AS ENUM ('explicit_year', 'inferred_year', 'user_corrected');
CREATE TYPE workout_status AS ENUM (
  'historical_unclassified', 'completed_as_prescribed', 'modified', 'supplemental', 'in_progress'
);
CREATE TYPE workout_source AS ENUM ('import', 'manual');
CREATE TYPE review_state_obs AS ENUM ('auto_accepted', 'reviewed');
CREATE TYPE exercise_resolution AS ENUM ('alias_exact', 'user_mapped', 'user_created');
CREATE TYPE segment_kind AS ENUM (
  'main', 'drop', 'continuation', 'partial', 'unresolved_extra', 'unresolved_chain'
);
CREATE TYPE segment_resolution AS ENUM (
  'rest_pause_round', 'partial_reps', 'assisted_extra_reps', 'drop', 'separate_set', 'kept_unresolved'
);
CREATE TYPE set_type AS ENUM ('working', 'drop', 'failure', 'warmup', 'backoff');
CREATE TYPE weight_kind AS ENUM ('external', 'bodyweight', 'added', 'unknown');
CREATE TYPE side AS ENUM ('left', 'right');
CREATE TYPE grip AS ENUM ('normal', 'hammer');
CREATE TYPE speed_unit AS ENUM ('mph_assumed', 'mph_confirmed', 'unknown');
CREATE TYPE decision_type AS ENUM (
  'set_date', 'resolve_exercise_name', 'create_exercise', 'approve_alias',
  'assign_variant', 'assign_gym', 'resolve_extra_reps', 'resolve_unresolved_chain',
  'edit_set_value', 'split_session', 'merge_sessions', 'exclude_lines',
  'choose_duplicate', 'accept_year_inference', 'set_weight_unit'
);
CREATE TYPE decision_scope AS ENUM (
  'this_line', 'this_session', 'this_exercise_everywhere', 'global_rule'
);
CREATE TYPE pattern_kind AS ENUM (
  'third_number_extra', 'plus_reps', 'ascending_chain', 'bare_reps_meaning', 'modifier_word'
);
CREATE TYPE validation_stage AS ENUM (
  'V0_file', 'V1_lines', 'V2_census', 'V3_values', 'V4_dates',
  'V5_ledger', 'V6_db_readback', 'V7_overlap', 'V8_sample', 'V9_anomalies'
);
CREATE TYPE validation_run_status AS ENUM (
  'passed', 'passed_with_explained_differences', 'failed'
);
CREATE TYPE check_scope AS ENUM ('batch', 'file', 'record', 'line', 'set');
CREATE TYPE check_status AS ENUM ('pass', 'fail', 'explained');
CREATE TYPE signoff_verdict AS ENUM ('accepted', 'accepted_with_exceptions', 'rejected');
