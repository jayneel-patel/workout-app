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
  const raw = [
    input.weight != null ? `${input.weight}${unit === "lb" || unit === "kg" ? unit : ""}` : "",
    input.reps != null ? `x${input.reps}` : "",
  ]
    .join(" ")
    .trim() || "set";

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
  const kind =
    input.weightKind ??
    (input.weight == null ? "unknown" : "external");
  const raw = [
    input.weight != null ? `${input.weight}${unit === "lb" || unit === "kg" ? unit : ""}` : "",
    input.reps != null ? `x${input.reps}` : "",
  ]
    .join(" ")
    .trim() || "set";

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
