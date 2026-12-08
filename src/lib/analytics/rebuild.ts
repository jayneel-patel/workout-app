import type pg from "pg";
import { loadStrengthPoints } from "./loadSegments";
import { detectMilestones } from "./milestones";

/** Backfill weight_unit + excluded_from_strength for imported sets (Phase 1 left them unresolved). */
export async function backfillWeightUnits(
  client: pg.PoolClient,
  userId: string,
): Promise<{ updated: number }> {
  // Prefer user unit for load rows; variant stack_index overrides when linked.
  await client.query(
    `UPDATE workout_sets ws
     SET weight_unit = COALESCE(
           NULLIF(v.weight_unit, 'unresolved'::weight_unit),
           CASE
             WHEN ws.weight_kind = 'bodyweight' THEN
               CASE u.preferred_weight_unit WHEN 'kg' THEN 'kg'::weight_unit ELSE 'lb'::weight_unit END
             WHEN ws.weight_logged IS NOT NULL THEN
               CASE u.preferred_weight_unit WHEN 'kg' THEN 'kg'::weight_unit ELSE 'lb'::weight_unit END
             ELSE 'unresolved'::weight_unit
           END
         ),
         updated_at = now()
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     JOIN users u ON u.id = w.user_id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     WHERE ws.workout_exercise_id = we.id
       AND w.user_id = $1::uuid`,
    [userId],
  );

  const excluded = await client.query(
    `UPDATE workout_sets ws
     SET excluded_from_strength = (
           ws.tags && ARRAY['spotter','assisted','partner_assisted','failed','partial','pain_mention']::text[]
           OR ws.segment_kind IN ('unresolved_extra','unresolved_chain','partial')
           OR (ws.weight_unit = 'unresolved' AND ws.weight_kind <> 'bodyweight')
         ),
         updated_at = now()
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE ws.workout_exercise_id = we.id
       AND w.user_id = $1::uuid
     RETURNING ws.id`,
    [userId],
  );

  return { updated: excluded.rowCount ?? 0 };
}

/** Wipe + rewrite progress_milestones from signed-off effective segments. */
export async function rebuildMilestones(
  client: pg.PoolClient,
  userId: string,
): Promise<{ milestones: number }> {
  await client.query(`DELETE FROM progress_milestones WHERE user_id = $1::uuid`, [userId]);
  const points = await loadStrengthPoints(client, userId);
  // Persist high-signal milestones; reps_at_weight stays compute-only (very high cardinality).
  const milestones = detectMilestones(points).filter(
    (m) => m.type === "weight_pr" || m.type === "e1rm_pr" || m.type === "round_weight" || m.type === "rep_pr",
  );

  const chunk = 200;
  for (let i = 0; i < milestones.length; i += chunk) {
    const slice = milestones.slice(i, i + chunk);
    const values: unknown[] = [];
    const placeholders: string[] = [];
    let n = 1;
    for (const m of slice) {
      if (!m.exerciseId) continue;
      placeholders.push(
        `($${n++}::uuid,$${n++}::uuid,$${n++}::uuid,$${n++}::milestone_type,$${n++}::date,$${n++},$${n++},$${n++}::weight_unit,$${n++}::uuid,$${n++})`,
      );
      values.push(
        userId,
        m.exerciseId,
        m.variantId,
        m.type,
        m.achievedOn,
        m.value,
        m.secondaryValue,
        m.weightUnit,
        m.sourceSetId,
        m.label,
      );
    }
    if (!placeholders.length) continue;
    await client.query(
      `INSERT INTO progress_milestones (
         user_id, exercise_id, variant_id, milestone_type, achieved_on,
         value, secondary_value, weight_unit, source_set_id, label
       ) VALUES ${placeholders.join(",")}`,
      values,
    );
  }
  return { milestones: milestones.length };
}

export async function rebuildAnalytics(
  client: pg.PoolClient,
  userId: string,
): Promise<{ units: { updated: number }; milestones: { milestones: number } }> {
  const units = await backfillWeightUnits(client, userId);
  const milestones = await rebuildMilestones(client, userId);
  return { units, milestones };
}
