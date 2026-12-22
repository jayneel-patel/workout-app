import type pg from "pg";

export interface VarietyChoice {
  exerciseId: string;
  variantId: string;
  variantName: string;
  previousVariantName: string | null;
}

/**
 * Prefer a setup this plan has used before, but not on the most recent session.
 * Returns only exercises where that alternate setup is known.
 */
export async function suggestRotationVariety(
  client: pg.PoolClient,
  userId: string,
  templateId: string,
  templateName: string,
): Promise<VarietyChoice[]> {
  const { rows } = await client.query<{
    workout_id: string;
    exercise_id: string;
    variant_id: string | null;
    variant_name: string | null;
  }>(
    `SELECT w.id::text AS workout_id, we.exercise_id::text, we.variant_id::text, v.name AS variant_name
     FROM workouts w
     JOIN workout_exercises we ON we.workout_id = w.id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     WHERE w.user_id = $1::uuid
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND (
         w.template_id = $2::uuid
         OR lower(trim(COALESCE(w.title_raw, ''))) = lower(trim($3))
       )
     ORDER BY w.performed_on DESC, w.session_ordinal DESC, we.exercise_order ASC
     LIMIT 80`,
    [userId, templateId, templateName],
  );

  const sessionOrder: string[] = [];
  const bySession = new Map<string, Map<string, { variantId: string; variantName: string }>>();
  for (const row of rows) {
    if (!sessionOrder.includes(row.workout_id)) sessionOrder.push(row.workout_id);
    if (!row.variant_id || !row.variant_name) continue;
    let exercises = bySession.get(row.workout_id);
    if (!exercises) {
      exercises = new Map();
      bySession.set(row.workout_id, exercises);
    }
    if (!exercises.has(row.exercise_id)) {
      exercises.set(row.exercise_id, { variantId: row.variant_id, variantName: row.variant_name });
    }
  }

  if (sessionOrder.length < 2) return [];
  const latest = bySession.get(sessionOrder[0]!) ?? new Map();
  const choices: VarietyChoice[] = [];

  const exerciseIds = new Set<string>();
  for (const sessionId of sessionOrder) {
    for (const exerciseId of bySession.get(sessionId)?.keys() ?? []) exerciseIds.add(exerciseId);
  }

  for (const exerciseId of exerciseIds) {
    const last = latest.get(exerciseId);
    let alternate: { variantId: string; variantName: string } | null = null;
    for (const sessionId of sessionOrder.slice(1)) {
      const used = bySession.get(sessionId)?.get(exerciseId);
      if (!used) continue;
      if (!last || used.variantId !== last.variantId) {
        alternate = used;
        break;
      }
    }
    if (!alternate) continue;
    choices.push({
      exerciseId,
      variantId: alternate.variantId,
      variantName: alternate.variantName,
      previousVariantName: last?.variantName ?? null,
    });
  }
  return choices;
}
