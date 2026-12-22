import type pg from "pg";
import type { FirstSetSuggestion } from "./suggestions";

/**
 * If the last like-for-like session hit its reps and the exercise has a weight step,
 * suggest that step above the last working weight.
 */
export async function applyIncrementProgression(
  client: pg.PoolClient,
  userId: string,
  suggestion: FirstSetSuggestion,
): Promise<FirstSetSuggestion> {
  if (suggestion.weight == null || suggestion.reps == null || !suggestion.performedOn) return suggestion;

  const { rows: exerciseRows } = await client.query<{ default_increment: string | null }>(
    `SELECT default_increment::text FROM exercises WHERE id = $1::uuid AND user_id = $2::uuid`,
    [suggestion.exerciseId, userId],
  );
  const increment = exerciseRows[0]?.default_increment != null ? Number(exerciseRows[0].default_increment) : null;
  if (increment == null || !(increment > 0)) return suggestion;

  const { rows } = await client.query<{ reps: string | null; weight: string | null }>(
    `SELECT ws.reps::text, ws.weight_logged::text AS weight
     FROM workouts w
     JOIN workout_exercises we ON we.workout_id = w.id
     JOIN workout_sets ws ON ws.workout_exercise_id = we.id
     WHERE w.user_id = $1::uuid
       AND we.exercise_id = $2::uuid
       AND ($3::uuid IS NULL OR we.variant_id = $3::uuid)
       AND w.performed_on = $4::date
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND we.skipped_at IS NULL
       AND ws.segment_index = 1
       AND COALESCE(ws.segment_kind, 'main') = 'main'
     ORDER BY w.session_ordinal DESC, ws.set_number ASC`,
    [userId, suggestion.exerciseId, suggestion.variantId, suggestion.performedOn],
  );
  if (!rows.length) return suggestion;

  const hit = rows.every((row) => row.reps != null && Number(row.reps) >= suggestion.reps!);
  if (!hit) return suggestion;

  const nextWeight = Math.round((suggestion.weight + increment) * 100) / 100;
  const unit = suggestion.weightUnit === "kg" ? "kg" : "";
  return {
    ...suggestion,
    weight: nextWeight,
    label: `${nextWeight}${unit} × ${suggestion.reps} · up ${increment}${unit} after ${suggestion.performedOn}`,
  };
}
