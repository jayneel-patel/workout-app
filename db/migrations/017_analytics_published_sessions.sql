-- Charts previously required a signed-off import batch. Later imports stay
-- `not_run`, and sessions logged in the app have no batch at all, so published
-- work after the original sign-off never reached the graphs.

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
LEFT JOIN import_batches b ON b.id = w.import_batch_id
WHERE w.status IN (
    'historical_unclassified',
    'completed_as_prescribed',
    'modified',
    'supplemental'
  )
  AND (
    w.import_batch_id IS NULL
    OR b.validation_status IS DISTINCT FROM 'failed'
  )
  AND ws.excluded_from_strength = false
  AND ws.segment_kind NOT IN ('unresolved_extra', 'unresolved_chain', 'partial')
  AND (
    ws.weight_unit <> 'unresolved'
    OR ws.weight_kind = 'bodyweight'
  )
  AND NOT (ws.tags && ARRAY[
    'spotter', 'assisted', 'partner_assisted', 'failed', 'partial', 'pain_mention'
  ]::text[]);
