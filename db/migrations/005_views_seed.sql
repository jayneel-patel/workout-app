-- Derived views (recomputable) + local single-user seed

CREATE OR REPLACE VIEW v_effective_segments AS
SELECT
  ws.*,
  we.workout_id,
  we.exercise_id,
  we.variant_id,
  w.user_id,
  w.performed_on
FROM workout_sets ws
JOIN workout_exercises we ON we.id = ws.workout_exercise_id
JOIN workouts w ON w.id = we.workout_id
WHERE ws.excluded_from_strength = false
  AND ws.segment_kind NOT IN ('unresolved_extra', 'unresolved_chain')
  AND ws.weight_unit <> 'unresolved'
  AND NOT (ws.tags && ARRAY[
    'spotter', 'assisted', 'partner_assisted', 'failed', 'partial', 'pain_mention'
  ]::text[]);

-- Placeholder render: enough for smoke tests; V6 will refine formatting.
CREATE OR REPLACE VIEW v_session_render AS
SELECT
  w.id AS workout_id,
  w.user_id,
  w.performed_on,
  w.original_date_text,
  w.title_raw,
  string_agg(
    format(
      E'%s\n%s',
      we.original_label,
      coalesce((
        SELECT string_agg(ws.raw_set_text, E'\n' ORDER BY ws.set_number, ws.segment_index)
        FROM workout_sets ws
        WHERE ws.workout_exercise_id = we.id
          AND ws.segment_index = 1
      ), '')
    ),
    E'\n\n' ORDER BY we.exercise_order
  ) AS rendered_text
FROM workouts w
LEFT JOIN workout_exercises we ON we.workout_id = w.id
GROUP BY w.id, w.user_id, w.performed_on, w.original_date_text, w.title_raw;

CREATE OR REPLACE VIEW v_import_reconciliation AS
SELECT
  b.id AS import_batch_id,
  b.user_id,
  b.file_name,
  b.file_sha256,
  b.line_count,
  b.status,
  b.validation_status,
  b.parse_summary,
  (SELECT count(*) FROM raw_import_lines l WHERE l.import_batch_id = b.id) AS raw_line_rows,
  (SELECT count(*) FROM raw_import_records r WHERE r.import_batch_id = b.id) AS raw_record_rows,
  (SELECT count(*) FROM workouts w WHERE w.import_batch_id = b.id) AS workout_rows
FROM import_batches b;

-- Local single-user row (Phase 1). Id is stable so scripts can reference it.
INSERT INTO users (id, display_name, preferred_weight_unit, timezone, preferences)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'You',
  'lb',
  'America/New_York',
  '{}'::jsonb
)
ON CONFLICT (id) DO NOTHING;
