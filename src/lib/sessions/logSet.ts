import type pg from "pg";

export interface LogSetInput {
  workoutExerciseId: string;
  weight?: number | null;
  reps?: number | null;
  weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
  weightKind?: "external" | "bodyweight" | "added" | "unknown";
  notes?: string;
}

export interface LogSetResult {
  setId: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
}

function formatRawSetText(
  weight: number | null | undefined,
  reps: number | null | undefined,
  unit: string,
): string {
  const unitTag = unit === "kg" ? "kg" : "";
  return (
    [weight != null ? `${weight}${unitTag}` : "", reps != null ? `x${reps}` : ""]
      .join(" ")
      .trim() || "set"
  );
}

/** Append a working set to a live session exercise block. */
export async function logSessionSet(
  client: pg.PoolClient,
  userId: string,
  input: LogSetInput,
): Promise<LogSetResult> {
  const { rows: owned } = await client.query<{ id: string; workout_id: string }>(
    `SELECT we.id::text, we.workout_id::text
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')`,
    [input.workoutExerciseId, userId],
  );
  if (!owned[0]) throw new Error("Exercise block not found or session is not active");

  // Promote planned → in_progress on first logged set
  await client.query(
    `UPDATE workouts SET status = 'in_progress', updated_at = now()
     WHERE id = $1::uuid AND status = 'planned'`,
    [owned[0].workout_id],
  );

  const { rows: nextRows } = await client.query<{ next: string }>(
    `SELECT coalesce(max(set_number), 0) + 1 AS next
     FROM workout_sets WHERE workout_exercise_id = $1::uuid`,
    [input.workoutExerciseId],
  );
  const setNumber = Number(nextRows[0]!.next);

  const unit = input.weightUnit ?? "lb";
  const kind = input.weightKind ?? (input.weight == null ? "unknown" : "external");
  const raw = formatRawSetText(input.weight, input.reps, unit);

  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO workout_sets (
       workout_exercise_id, set_number, segment_index, segment_kind, set_type,
       weight_logged, weight_kind, weight_unit, weight_basis, reps,
       raw_set_text, raw_segment_text, source_line, raw_import_line_id, notes
     ) VALUES (
       $1::uuid, $2::smallint, 1::smallint, 'main', 'working',
       $3, $4::weight_kind, $5::weight_unit, 'total', $6,
       $7, $7, $8::int, NULL, $9::text[]
     )
     RETURNING id::text`,
    [
      input.workoutExerciseId,
      setNumber,
      input.weight ?? null,
      kind,
      unit,
      input.reps ?? null,
      raw,
      setNumber,
      input.notes ? [input.notes] : [],
    ],
  );

  return {
    setId: rows[0]!.id,
    setNumber,
    weight: input.weight ?? null,
    reps: input.reps ?? null,
  };
}

export interface UpdateSetInput {
  setId: string;
  weight?: number | null;
  reps?: number | null;
  weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
  weightKind?: "external" | "bodyweight" | "added" | "unknown";
}

/** Edit an existing set on an active (draft) session. */
export async function updateSessionSet(
  client: pg.PoolClient,
  userId: string,
  input: UpdateSetInput,
): Promise<LogSetResult> {
  const { rows: owned } = await client.query<{
    id: string;
    set_number: number;
    weight_unit: string;
    weight_kind: string;
  }>(
    `SELECT ws.id::text, ws.set_number, ws.weight_unit::text, ws.weight_kind::text
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE ws.id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')
       AND ws.segment_index = 1`,
    [input.setId, userId],
  );
  if (!owned[0]) throw new Error("Set not found or session is not editable");

  const unit = input.weightUnit ?? (owned[0].weight_unit as UpdateSetInput["weightUnit"]) ?? "lb";
  const kind = input.weightKind ?? (input.weight == null ? "unknown" : "external");
  const raw = formatRawSetText(input.weight, input.reps, unit);

  await client.query(
    `UPDATE workout_sets
     SET weight_logged = $2,
         reps = $3,
         weight_unit = $4::weight_unit,
         weight_kind = $5::weight_kind,
         raw_set_text = $6,
         raw_segment_text = $6,
         updated_at = now()
     WHERE id = $1::uuid`,
    [input.setId, input.weight ?? null, input.reps ?? null, unit, kind, raw],
  );

  return {
    setId: owned[0].id,
    setNumber: owned[0].set_number,
    weight: input.weight ?? null,
    reps: input.reps ?? null,
  };
}

/** Remove a logged set from an active (draft) session and re-number remaining sets. */
export async function deleteSessionSet(
  client: pg.PoolClient,
  userId: string,
  setId: string,
): Promise<{ workoutExerciseId: string; deletedSetNumber: number }> {
  const { rows: owned } = await client.query<{
    workout_exercise_id: string;
    set_number: number;
  }>(
    `SELECT ws.workout_exercise_id::text, ws.set_number
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE ws.id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')`,
    [setId, userId],
  );
  if (!owned[0]) throw new Error("Set not found or session is not editable");

  const { workout_exercise_id: workoutExerciseId, set_number: deletedSetNumber } = owned[0];

  const { rows: doomed } = await client.query<{ id: string }>(
    `SELECT id::text FROM workout_sets
     WHERE workout_exercise_id = $1::uuid AND set_number = $2`,
    [workoutExerciseId, deletedSetNumber],
  );
  const doomedIds = doomed.map((r) => r.id);

  if (doomedIds.length > 0) {
    // Imported workouts may link raw_import_lines.committed_set_id without ON DELETE SET NULL.
    await client.query(
      `UPDATE raw_import_lines SET committed_set_id = NULL WHERE committed_set_id = ANY($1::uuid[])`,
      [doomedIds],
    );
    await client.query(`DELETE FROM workout_sets WHERE id = ANY($1::uuid[])`, [doomedIds]);
  }

  // Two-step shift avoids UNIQUE (workout_exercise_id, set_number, segment_index) collisions.
  await client.query(
    `UPDATE workout_sets
     SET set_number = set_number + 1000
     WHERE workout_exercise_id = $1::uuid AND set_number > $2`,
    [workoutExerciseId, deletedSetNumber],
  );
  await client.query(
    `UPDATE workout_sets
     SET set_number = set_number - 1001, updated_at = now()
     WHERE workout_exercise_id = $1::uuid AND set_number > 1000`,
    [workoutExerciseId],
  );

  return { workoutExerciseId, deletedSetNumber };
}
