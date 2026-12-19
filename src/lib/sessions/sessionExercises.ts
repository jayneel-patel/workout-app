import { randomUUID } from "node:crypto";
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

async function cleanupOrphanSuperset(
  client: pg.PoolClient,
  workoutId: string,
  groupId: string | null,
): Promise<void> {
  if (!groupId) return;
  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text FROM workout_exercises
     WHERE workout_id = $1::uuid AND skipped_at IS NULL AND superset_group_id = $2::uuid`,
    [workoutId, groupId],
  );
  if (rows.length <= 1) {
    await client.query(
      `UPDATE workout_exercises SET superset_group_id = NULL, updated_at = now()
       WHERE workout_id = $1::uuid AND superset_group_id = $2::uuid`,
      [workoutId, groupId],
    );
  }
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
    superset_group_id: string | null;
  }>(
    `SELECT we.id::text, we.exercise_id::text, we.skipped_at::text, we.superset_group_id::text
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
     SET skipped_at = now(), skip_reason = $2, superset_group_id = NULL, updated_at = now()
     WHERE id = $1::uuid`,
    [workoutExerciseId, reason.slice(0, 120)],
  );
  await cleanupOrphanSuperset(client, workoutId, row.superset_group_id);

  const substitutes = await suggestSubstitutes(client, userId, row.exercise_id);
  return { ok: true, substitutes };
}

export async function addWorkoutExercise(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  opts: {
    exerciseId: string;
    variantId?: string | null;
    supersetWithWorkoutExerciseId?: string | null;
  },
): Promise<
  | {
      ok: true;
      workoutExerciseId: string;
      exerciseId: string;
      exerciseName: string;
      variantId: string | null;
      variantName: string | null;
      supersetGroupId: string | null;
      order: number;
      variants: { id: string; name: string }[];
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

  let supersetGroupId: string | null = null;
  let order: number;

  if (opts.supersetWithWorkoutExerciseId) {
    const { rows: anchorRows } = await client.query<{
      id: string;
      exercise_order: number;
      superset_group_id: string | null;
    }>(
      `SELECT id::text, exercise_order, superset_group_id::text
       FROM workout_exercises
       WHERE id = $1::uuid AND workout_id = $2::uuid AND skipped_at IS NULL`,
      [opts.supersetWithWorkoutExerciseId, workoutId],
    );
    const anchor = anchorRows[0];
    if (!anchor) return { ok: false, error: "Anchor exercise not found in this session" };

    supersetGroupId = anchor.superset_group_id ?? randomUUID();
    if (!anchor.superset_group_id) {
      await client.query(
        `UPDATE workout_exercises SET superset_group_id = $2::uuid, updated_at = now()
         WHERE id = $1::uuid`,
        [anchor.id, supersetGroupId],
      );
    }

    const { rows: groupTail } = await client.query<{ max_order: string }>(
      `SELECT coalesce(max(exercise_order), $3)::text AS max_order
       FROM workout_exercises
       WHERE workout_id = $1::uuid AND skipped_at IS NULL AND superset_group_id = $2::uuid`,
      [workoutId, supersetGroupId, anchor.exercise_order],
    );
    order = Number(groupTail[0]!.max_order) + 1;

    // Shift subsequent exercises down by 1 without tripping UNIQUE (workout_id, exercise_order)
    await client.query(
      `UPDATE workout_exercises
       SET exercise_order = exercise_order + 1000
       WHERE workout_id = $1::uuid AND exercise_order >= $2`,
      [workoutId, order],
    );
    await client.query(
      `UPDATE workout_exercises
       SET exercise_order = exercise_order - 999, updated_at = now()
       WHERE workout_id = $1::uuid AND exercise_order >= 1000`,
      [workoutId],
    );
  } else {
    const { rows: ord } = await client.query<{ next: string }>(
      `SELECT coalesce(max(exercise_order), 0) + 1 AS next
       FROM workout_exercises WHERE workout_id = $1::uuid`,
      [workoutId],
    );
    order = Number(ord[0]!.next);
  }

  const { rows: inserted } = await client.query<{ id: string }>(
    `INSERT INTO workout_exercises (
       workout_id, exercise_id, variant_id, exercise_order, original_label,
       qualifiers, resolution, superset_group_id, notes
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, $5,
       '{}', 'user_created', $6::uuid, NULL
     )
     RETURNING id::text`,
    [
      workoutId,
      opts.exerciseId,
      variantId,
      order,
      variantName ? `${ex[0].name} · ${variantName}` : ex[0].name,
      supersetGroupId,
    ],
  );

  const { rows: variantRows } = await client.query<{ id: string; name: string }>(
    `SELECT id::text, name FROM exercise_variants
     WHERE user_id = $1::uuid AND exercise_id = $2::uuid
     ORDER BY lower(name)`,
    [userId, opts.exerciseId],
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
    supersetGroupId,
    order,
    variants: variantRows,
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
  | {
      ok: true;
      variantId: string | null;
      variantName: string | null;
      suggestion: Awaited<ReturnType<typeof suggestFirstSet>>;
    }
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

  const suggestion = await suggestFirstSet(client, userId, {
    exerciseId: row.exercise_id,
    variantId,
    exerciseName: row.exercise_name,
  });

  return { ok: true, variantId, variantName, suggestion };
}

/** Pair an exercise into a superset with another exercise in the same session, or unlink it. */
export async function updateWorkoutExerciseSuperset(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  workoutExerciseId: string,
  opts: { pairWithWorkoutExerciseId?: string | null },
): Promise<{ ok: true; supersetGroupId: string | null; orderedIds: string[] } | { ok: false; error: string }> {
  const { rows: active } = await client.query<{
    id: string;
    exercise_order: number;
    superset_group_id: string | null;
  }>(
    `SELECT we.id::text, we.exercise_order, we.superset_group_id::text
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.workout_id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')
       AND we.skipped_at IS NULL
     ORDER BY we.exercise_order`,
    [workoutId, userId],
  );

  const target = active.find((r) => r.id === workoutExerciseId);
  if (!target) return { ok: false, error: "Exercise not found in this session" };

  if (!opts.pairWithWorkoutExerciseId) {
    const oldGroup = target.superset_group_id;
    await client.query(
      `UPDATE workout_exercises SET superset_group_id = NULL, updated_at = now()
       WHERE id = $1::uuid`,
      [workoutExerciseId],
    );
    await cleanupOrphanSuperset(client, workoutId, oldGroup);
    return { ok: true, supersetGroupId: null, orderedIds: active.map((r) => r.id) };
  }

  if (opts.pairWithWorkoutExerciseId === workoutExerciseId) {
    return { ok: false, error: "Cannot superset an exercise with itself" };
  }

  const anchor = active.find((r) => r.id === opts.pairWithWorkoutExerciseId);
  if (!anchor) return { ok: false, error: "Target exercise not found in this session" };

  const oldGroup = target.superset_group_id;
  const groupId = anchor.superset_group_id ?? randomUUID();

  await client.query(
    `UPDATE workout_exercises SET superset_group_id = $2::uuid, updated_at = now()
     WHERE id = ANY($1::uuid[])`,
    [[anchor.id, target.id], groupId],
  );
  if (oldGroup && oldGroup !== groupId) {
    await cleanupOrphanSuperset(client, workoutId, oldGroup);
  }

  // Place target immediately after the last member of anchor's superset group
  const withoutTarget = active.filter((r) => r.id !== target.id);
  let insertAfterIdx = withoutTarget.findIndex((r) => r.id === anchor.id);
  for (let i = insertAfterIdx + 1; i < withoutTarget.length; i++) {
    if (withoutTarget[i]!.superset_group_id === groupId) insertAfterIdx = i;
    else break;
  }
  const nextOrder = [
    ...withoutTarget.slice(0, insertAfterIdx + 1).map((r) => r.id),
    target.id,
    ...withoutTarget.slice(insertAfterIdx + 1).map((r) => r.id),
  ];

  const reordered = await reorderWorkoutExercises(client, userId, workoutId, nextOrder);
  if (!reordered.ok) return reordered;

  return { ok: true, supersetGroupId: groupId, orderedIds: nextOrder };
}

/** Persist a new order of active exercises in an active (draft) session. */
export async function reorderWorkoutExercises(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  orderedIds: string[],
): Promise<{ ok: true; orderedIds: string[] } | { ok: false; error: string }> {
  const { rows: workout } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE id = $1::uuid AND user_id = $2::uuid AND status IN ('in_progress', 'planned')`,
    [workoutId, userId],
  );
  if (!workout[0]) return { ok: false, error: "Session not found or closed" };

  const { rows: allRows } = await client.query<{ id: string; skipped_at: string | null }>(
    `SELECT id::text, skipped_at::text
     FROM workout_exercises
     WHERE workout_id = $1::uuid
     ORDER BY exercise_order`,
    [workoutId],
  );
  if (allRows.length === 0) return { ok: true, orderedIds: [] };

  const activeSet = new Set(allRows.filter((r) => !r.skipped_at).map((r) => r.id));
  const seen = new Set<string>();
  const finalActive: string[] = [];
  for (const id of orderedIds) {
    if (activeSet.has(id) && !seen.has(id)) {
      seen.add(id);
      finalActive.push(id);
    }
  }
  for (const r of allRows) {
    if (!r.skipped_at && !seen.has(r.id)) finalActive.push(r.id);
  }
  const skippedIds = allRows.filter((r) => !!r.skipped_at).map((r) => r.id);
  const fullOrder = [...finalActive, ...skippedIds];

  // Two-step update avoids UNIQUE (workout_id, exercise_order) collisions.
  await client.query(
    `UPDATE workout_exercises SET exercise_order = exercise_order + 1000
     WHERE workout_id = $1::uuid`,
    [workoutId],
  );

  for (let i = 0; i < fullOrder.length; i++) {
    await client.query(
      `UPDATE workout_exercises
       SET exercise_order = $2, updated_at = now()
       WHERE id = $1::uuid`,
      [fullOrder[i]!, i + 1],
    );
  }

  return { ok: true, orderedIds: finalActive };
}
