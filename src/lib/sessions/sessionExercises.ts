import type pg from "pg";
import { suggestFirstSet } from "./suggestions";

export { SKIP_REASONS, type SkipReasonId } from "./skipReasons";

export interface SubstituteSuggestion {
  exerciseId: string;
  exerciseName: string;
  uses: number;
  muscleGroup: string | null;
}

export async function suggestSubstitutes(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  limit = 5,
): Promise<SubstituteSuggestion[]> {
  const { rows: src } = await client.query<{ primary_muscle_group: string | null }>(
    `SELECT primary_muscle_group::text FROM exercises WHERE id = $1::uuid AND user_id = $2::uuid`,
    [exerciseId, userId],
  );
  const muscle = src[0]?.primary_muscle_group ?? null;

  const { rows } = await client.query<{
    id: string;
    name: string;
    uses: string;
    muscle: string | null;
  }>(
    `SELECT e.id::text, e.canonical_name AS name,
            count(we.id)::text AS uses,
            e.primary_muscle_group::text AS muscle
     FROM exercises e
     LEFT JOIN workout_exercises we ON we.exercise_id = e.id AND we.skipped_at IS NULL
     WHERE e.user_id = $1::uuid
       AND e.archived_at IS NULL
       AND e.id <> $2::uuid
       AND (
         ($3::text IS NOT NULL AND e.primary_muscle_group::text = $3)
         OR ($3::text IS NULL)
       )
     GROUP BY e.id
     ORDER BY
       CASE WHEN $3::text IS NOT NULL AND e.primary_muscle_group::text = $3 THEN 0 ELSE 1 END,
       count(we.id) DESC,
       lower(e.canonical_name)
     LIMIT $4`,
    [userId, exerciseId, muscle, limit],
  );

  return rows.map((r) => ({
    exerciseId: r.id,
    exerciseName: r.name,
    uses: Number(r.uses),
    muscleGroup: r.muscle,
  }));
}

export async function skipWorkoutExercise(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  workoutExerciseId: string,
  reason: string,
): Promise<{ ok: true; substitutes: SubstituteSuggestion[] } | { ok: false; error: string }> {
  const { rows: owned } = await client.query<{
    id: string;
    exercise_id: string;
    skipped_at: string | null;
  }>(
    `SELECT we.id::text, we.exercise_id::text, we.skipped_at::text
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.id = $1::uuid AND we.workout_id = $2::uuid
       AND w.user_id = $3::uuid
       AND w.status IN ('in_progress', 'planned')`,
    [workoutExerciseId, workoutId, userId],
  );
  const row = owned[0];
  if (!row) return { ok: false, error: "Exercise not found in this session" };
  if (row.skipped_at) return { ok: false, error: "Already removed" };

  await client.query(
    `UPDATE workout_exercises
     SET skipped_at = now(), skip_reason = $2, updated_at = now()
     WHERE id = $1::uuid`,
    [workoutExerciseId, reason.slice(0, 120)],
  );

  const substitutes = await suggestSubstitutes(client, userId, row.exercise_id);
  return { ok: true, substitutes };
}

export async function addWorkoutExercise(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  opts: { exerciseId: string; variantId?: string | null },
): Promise<
  | {
      ok: true;
      workoutExerciseId: string;
      exerciseId: string;
      exerciseName: string;
      variantId: string | null;
      variantName: string | null;
      suggestion: Awaited<ReturnType<typeof suggestFirstSet>>;
    }
  | { ok: false; error: string }
> {
  const { rows: workout } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE id = $1::uuid AND user_id = $2::uuid AND status IN ('in_progress', 'planned')`,
    [workoutId, userId],
  );
  if (!workout[0]) return { ok: false, error: "Session not found or closed" };

  const { rows: ex } = await client.query<{ name: string }>(
    `SELECT canonical_name AS name FROM exercises
     WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [opts.exerciseId, userId],
  );
  if (!ex[0]) return { ok: false, error: "Exercise not found" };

  let variantId = opts.variantId ?? null;
  let variantName: string | null = null;
  if (variantId) {
    const { rows: v } = await client.query<{ name: string }>(
      `SELECT name FROM exercise_variants
       WHERE id = $1::uuid AND exercise_id = $2::uuid AND user_id = $3::uuid`,
      [variantId, opts.exerciseId, userId],
    );
    if (!v[0]) return { ok: false, error: "Setup not found" };
    variantName = v[0].name;
  }

  const { rows: ord } = await client.query<{ next: string }>(
    `SELECT coalesce(max(exercise_order), 0) + 1 AS next
     FROM workout_exercises WHERE workout_id = $1::uuid`,
    [workoutId],
  );
  const order = Number(ord[0]!.next);

  const { rows: inserted } = await client.query<{ id: string }>(
    `INSERT INTO workout_exercises (
       workout_id, exercise_id, variant_id, exercise_order, original_label,
       qualifiers, resolution, notes
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, $5,
       '{}', 'user_created', NULL
     )
     RETURNING id::text`,
    [
      workoutId,
      opts.exerciseId,
      variantId,
      order,
      variantName ? `${ex[0].name} · ${variantName}` : ex[0].name,
    ],
  );

  const suggestion = await suggestFirstSet(client, userId, {
    exerciseId: opts.exerciseId,
    variantId,
    exerciseName: ex[0].name,
  });

  return {
    ok: true,
    workoutExerciseId: inserted[0]!.id,
    exerciseId: opts.exerciseId,
    exerciseName: ex[0].name,
    variantId,
    variantName,
    suggestion,
  };
}

export async function updateWorkoutExerciseVariant(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  workoutExerciseId: string,
  variantId: string | null,
): Promise<
  | { ok: true; variantId: string | null; variantName: string | null }
  | { ok: false; error: string }
> {
  const { rows: owned } = await client.query<{
    id: string;
    exercise_id: string;
    exercise_name: string;
  }>(
    `SELECT we.id::text, we.exercise_id::text, e.canonical_name AS exercise_name
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     JOIN exercises e ON e.id = we.exercise_id
     WHERE we.id = $1::uuid AND we.workout_id = $2::uuid
       AND w.user_id = $3::uuid
       AND w.status IN ('in_progress', 'planned')
       AND we.skipped_at IS NULL`,
    [workoutExerciseId, workoutId, userId],
  );
  const row = owned[0];
  if (!row) return { ok: false, error: "Exercise not found in this session" };

  let variantName: string | null = null;
  if (variantId) {
    const { rows: v } = await client.query<{ name: string }>(
      `SELECT name FROM exercise_variants
       WHERE id = $1::uuid AND exercise_id = $2::uuid AND user_id = $3::uuid`,
      [variantId, row.exercise_id, userId],
    );
    if (!v[0]) return { ok: false, error: "Setup not found" };
    variantName = v[0].name;
  }

  await client.query(
    `UPDATE workout_exercises
     SET variant_id = $2::uuid,
         original_label = $3,
         updated_at = now()
     WHERE id = $1::uuid`,
    [
      workoutExerciseId,
      variantId,
      variantName ? `${row.exercise_name} · ${variantName}` : row.exercise_name,
    ],
  );

  return { ok: true, variantId, variantName };
}
