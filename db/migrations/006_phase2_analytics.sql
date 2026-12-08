-- Phase 2: progress milestones + analytics-ready effective segments

CREATE TYPE milestone_type AS ENUM (
  'weight_pr',
  'reps_at_weight_pr',
  'e1rm_pr',
  'session_volume_pr',
  'round_weight',
  'rep_pr'
);

CREATE TABLE progress_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  exercise_id uuid REFERENCES exercises(id),
  variant_id uuid REFERENCES exercise_variants(id),
  milestone_type milestone_type NOT NULL,
  achieved_on date NOT NULL,
  value numeric(10,2) NOT NULL,
  secondary_value numeric(10,2),
  weight_unit weight_unit,
  source_set_id uuid NOT NULL REFERENCES workout_sets(id),
  label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX progress_milestones_user_id_idx ON progress_milestones (user_id);
CREATE INDEX progress_milestones_exercise_idx ON progress_milestones (exercise_id);
CREATE INDEX progress_milestones_achieved_on_idx ON progress_milestones (achieved_on DESC);
CREATE UNIQUE INDEX progress_milestones_dedupe_idx
  ON progress_milestones (
    user_id,
    coalesce(exercise_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid),
    milestone_type,
    achieved_on,
    value,
    coalesce(secondary_value, -1),
    source_set_id
  );

-- Effective segments for strength analytics (signed-off batches only).
CREATE OR REPLACE VIEW v_effective_segments AS
SELECT
  ws.*,
  we.workout_id,
  we.exercise_id,
  we.variant_id,
  w.user_id,
  w.performed_on,
  w.import_batch_id
FROM workout_sets ws
JOIN workout_exercises we ON we.id = ws.workout_exercise_id
JOIN workouts w ON w.id = we.workout_id
JOIN import_batches b ON b.id = w.import_batch_id
WHERE b.validation_status = 'signed_off'
  AND ws.excluded_from_strength = false
  AND ws.segment_kind NOT IN ('unresolved_extra', 'unresolved_chain', 'partial')
  AND (
    ws.weight_unit <> 'unresolved'
    OR ws.weight_kind = 'bodyweight'
  )
  AND NOT (ws.tags && ARRAY[
    'spotter', 'assisted', 'partner_assisted', 'failed', 'partial', 'pain_mention'
  ]::text[]);
