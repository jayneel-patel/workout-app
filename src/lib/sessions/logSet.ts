import type pg from "pg";

export interface LogSetInput {
  workoutExerciseId: string;
  weight?: number | null;
  reps?: number | null;
  weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
  weightKind?: "external" | "bodyweight" | "added" | "unknown";
  notes?: string;
  /** When true, logs a drop-set segment attached to the latest (or specified) set of this movement. */
  isDrop?: boolean;
  setNumber?: number;
}

export interface LogSetResult {
  setId: string;
  setNumber: number;
  segmentIndex: number;
  dropSegment: number | null;
  segmentKind: string;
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

/** Append a working set (or a dropset segment on the latest set) to a live session exercise block. */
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

  let setNumber: number;
  let segmentIndex = 1;
  let dropSegment: number | null = null;
  let segmentKind: "main" | "drop" = "main";

  if (input.isDrop) {
    const { rows: latestRows } = await client.query<{ latest: string }>(
      `SELECT coalesce(max(set_number), 0)::text AS latest
       FROM workout_sets WHERE workout_exercise_id = $1::uuid`,
      [input.workoutExerciseId],
    );
    const latestSet = Number(latestRows[0]!.latest);
    if (latestSet < 1) {
      throw new Error("Log a working set before adding a drop set");
    }
    setNumber = input.setNumber && input.setNumber >= 1 && input.setNumber <= latestSet
      ? input.setNumber
      : latestSet;

    const { rows: parentRows } = await client.query<{ n: string }>(
      `SELECT count(*)::text AS n
       FROM workout_sets
       WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index = 1`,
      [input.workoutExerciseId, setNumber],
    );
    if (Number(parentRows[0]?.n ?? 0) < 1) {
      throw new Error("Log a working set before adding a drop set");
    }

    const { rows: segRows } = await client.query<{
      next_seg: string;
      next_drop: string;
    }>(
      `SELECT (coalesce(max(segment_index), 1) + 1)::text AS next_seg,
              (count(*) FILTER (WHERE segment_kind = 'drop') + 1)::text AS next_drop
       FROM workout_sets
       WHERE workout_exercise_id = $1::uuid AND set_number = $2`,
      [input.workoutExerciseId, setNumber],
    );
    segmentIndex = Number(segRows[0]!.next_seg);
    dropSegment = Number(segRows[0]!.next_drop);
    segmentKind = "drop";
  } else {
    const { rows: nextRows } = await client.query<{ next: string }>(
      `SELECT coalesce(max(set_number), 0) + 1 AS next
       FROM workout_sets WHERE workout_exercise_id = $1::uuid`,
      [input.workoutExerciseId],
    );
    setNumber = Number(nextRows[0]!.next);
  }

  const unit = input.weightUnit ?? "lb";
  const kind = input.weightKind ?? (input.weight == null ? "unknown" : "external");
  const raw = formatRawSetText(input.weight, input.reps, unit);

  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO workout_sets (
       workout_exercise_id, set_number, segment_index, drop_segment, segment_kind, set_type,
       weight_logged, weight_kind, weight_unit, weight_basis, reps,
       raw_set_text, raw_segment_text, source_line, raw_import_line_id, notes
     ) VALUES (
       $1::uuid, $2::smallint, $3::smallint, $4::smallint, $5::segment_kind, 'working',
       $6, $7::weight_kind, $8::weight_unit, 'total', $9,
       $10, $10, $2::int, NULL, $11::text[]
     )
     RETURNING id::text`,
    [
      input.workoutExerciseId,
      setNumber,
      segmentIndex,
      dropSegment,
      segmentKind,
      input.weight ?? null,
      kind,
      unit,
      input.reps ?? null,
      raw,
      input.notes ? [input.notes] : [],
    ],
  );

  if (segmentKind === "drop") {
    await refreshCombinedRawSetText(client, input.workoutExerciseId, setNumber);
  }

  return {
    setId: rows[0]!.id,
    setNumber,
    segmentIndex,
    dropSegment,
    segmentKind,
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

/** Edit an existing set (or drop segment) on an active (draft) session. */
export async function updateSessionSet(
  client: pg.PoolClient,
  userId: string,
  input: UpdateSetInput,
): Promise<LogSetResult> {
  const { rows: owned } = await client.query<{
    id: string;
    workout_exercise_id: string;
    set_number: number;
    segment_index: number;
    drop_segment: number | null;
    segment_kind: string;
    weight_unit: string;
    weight_kind: string;
  }>(
    `SELECT ws.id::text, ws.workout_exercise_id::text, ws.set_number, ws.segment_index, ws.drop_segment,
            ws.segment_kind::text, ws.weight_unit::text, ws.weight_kind::text
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE ws.id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')`,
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

  await refreshCombinedRawSetText(client, owned[0].workout_exercise_id, owned[0].set_number);

  return {
    setId: owned[0].id,
    setNumber: owned[0].set_number,
    segmentIndex: owned[0].segment_index,
    dropSegment: owned[0].drop_segment,
    segmentKind: owned[0].segment_kind,
    weight: input.weight ?? null,
    reps: input.reps ?? null,
  };
}

/**
 * Remove a logged set (or a single drop segment) from an active session and re-number cleanly.
 * - Deleting a drop segment (`segment_index > 1`) removes just that drop.
 * - Deleting a main set (`segment_index = 1`) removes the whole set including attached drops.
 */
export async function deleteSessionSet(
  client: pg.PoolClient,
  userId: string,
  setId: string,
): Promise<{
  workoutExerciseId: string;
  deletedSetNumber: number;
  deletedSegmentIndex: number;
}> {
  const { rows: owned } = await client.query<{
    workout_exercise_id: string;
    set_number: number;
    segment_index: number;
  }>(
    `SELECT ws.workout_exercise_id::text, ws.set_number, ws.segment_index
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE ws.id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')`,
    [setId, userId],
  );
  if (!owned[0]) throw new Error("Set not found or session is not editable");

  const {
    workout_exercise_id: workoutExerciseId,
    set_number: deletedSetNumber,
    segment_index: deletedSegmentIndex,
  } = owned[0];

  if (deletedSegmentIndex > 1) {
    await client.query(
      `UPDATE raw_import_lines SET committed_set_id = NULL WHERE committed_set_id = $1::uuid`,
      [setId],
    );
    await client.query(`DELETE FROM workout_sets WHERE id = $1::uuid`, [setId]);

    await compactExtraSegments(client, workoutExerciseId, deletedSetNumber);
    await refreshCombinedRawSetText(client, workoutExerciseId, deletedSetNumber);

    return { workoutExerciseId, deletedSetNumber, deletedSegmentIndex };
  }

  const { rows: doomed } = await client.query<{ id: string }>(
    `SELECT id::text FROM workout_sets
     WHERE workout_exercise_id = $1::uuid AND set_number = $2`,
    [workoutExerciseId, deletedSetNumber],
  );
  const doomedIds = doomed.map((r) => r.id);

  if (doomedIds.length > 0) {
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

  return { workoutExerciseId, deletedSetNumber, deletedSegmentIndex };
}

/** Reattach a drop segment to another working set on the same movement. */
export async function moveSessionDrop(
  client: pg.PoolClient,
  userId: string,
  setId: string,
  targetSetNumber: number,
): Promise<{
  setId: string;
  workoutExerciseId: string;
  fromSetNumber: number;
  setNumber: number;
  segmentIndex: number;
  dropSegment: number | null;
}> {
  if (!Number.isInteger(targetSetNumber) || targetSetNumber < 1) {
    throw new Error("Choose a set to attach this drop to");
  }

  const { rows: owned } = await client.query<{
    id: string;
    workout_exercise_id: string;
    set_number: number;
    segment_index: number;
    segment_kind: string;
  }>(
    `SELECT ws.id::text, ws.workout_exercise_id::text, ws.set_number, ws.segment_index,
            ws.segment_kind::text
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE ws.id = $1::uuid AND w.user_id = $2::uuid
       AND w.status IN ('in_progress', 'planned')`,
    [setId, userId],
  );
  if (!owned[0]) throw new Error("Drop not found or session is not editable");
  if (owned[0].segment_index <= 1) throw new Error("Only a drop set can be moved");

  const workoutExerciseId = owned[0].workout_exercise_id;
  const fromSetNumber = owned[0].set_number;
  if (fromSetNumber === targetSetNumber) {
    const { rows: current } = await client.query<{
      segment_index: number;
      drop_segment: number | null;
    }>(
      `SELECT segment_index, drop_segment FROM workout_sets WHERE id = $1::uuid`,
      [setId],
    );
    return {
      setId,
      workoutExerciseId,
      fromSetNumber,
      setNumber: fromSetNumber,
      segmentIndex: current[0]?.segment_index ?? owned[0].segment_index,
      dropSegment: current[0]?.drop_segment ?? null,
    };
  }

  const { rows: parentRows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM workout_sets
     WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index = 1`,
    [workoutExerciseId, targetSetNumber],
  );
  if (Number(parentRows[0]?.n ?? 0) < 1) {
    throw new Error("That set is not on this movement");
  }

  // Park the moving drop so unique (set_number, segment_index) stays free while both sets compact.
  await client.query(
    `UPDATE workout_sets
     SET segment_index = segment_index + 10000, updated_at = now()
     WHERE id = $1::uuid`,
    [setId],
  );

  await compactExtraSegments(client, workoutExerciseId, fromSetNumber);

  const { rows: nextRows } = await client.query<{ next_seg: string; next_drop: string }>(
    `SELECT (coalesce(max(segment_index), 1) + 1)::text AS next_seg,
            (count(*) FILTER (WHERE segment_kind = 'drop') + 1)::text AS next_drop
     FROM workout_sets
     WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index < 10000`,
    [workoutExerciseId, targetSetNumber],
  );
  const segmentIndex = Number(nextRows[0]!.next_seg);
  const dropSegment = Number(nextRows[0]!.next_drop);

  await client.query(
    `UPDATE workout_sets
     SET set_number = $2::smallint,
         segment_index = $3::smallint,
         drop_segment = CASE WHEN segment_kind = 'drop' THEN $4::smallint ELSE drop_segment END,
         source_line = $2::int,
         updated_at = now()
     WHERE id = $1::uuid`,
    [setId, targetSetNumber, segmentIndex, dropSegment],
  );

  await refreshCombinedRawSetText(client, workoutExerciseId, fromSetNumber);
  await refreshCombinedRawSetText(client, workoutExerciseId, targetSetNumber);

  return {
    setId,
    workoutExerciseId,
    fromSetNumber,
    setNumber: targetSetNumber,
    segmentIndex,
    dropSegment,
  };
}

async function compactExtraSegments(
  client: pg.PoolClient,
  workoutExerciseId: string,
  setNumber: number,
) {
  const { rows: remaining } = await client.query<{ id: string }>(
    `SELECT id::text FROM workout_sets
     WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index > 1 AND segment_index < 10000
     ORDER BY segment_index`,
    [workoutExerciseId, setNumber],
  );
  if (remaining.length === 0) return;

  await client.query(
    `UPDATE workout_sets
     SET segment_index = segment_index + 1000
     WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index > 1 AND segment_index < 10000`,
    [workoutExerciseId, setNumber],
  );
  for (let i = 0; i < remaining.length; i++) {
    await client.query(
      `UPDATE workout_sets
       SET segment_index = $2,
           drop_segment = CASE WHEN segment_kind = 'drop' THEN $3 ELSE drop_segment END,
           updated_at = now()
       WHERE id = $1::uuid`,
      [remaining[i]!.id, i + 2, i + 1],
    );
  }
}

async function refreshCombinedRawSetText(
  client: pg.PoolClient,
  workoutExerciseId: string,
  setNumber: number,
) {
  const { rows } = await client.query<{
    raw_segment_text: string;
    weight_logged: string | null;
    reps: string | null;
    weight_unit: string;
  }>(
    `SELECT raw_segment_text, weight_logged::text, reps::text, weight_unit::text
     FROM workout_sets
     WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index < 10000
     ORDER BY segment_index`,
    [workoutExerciseId, setNumber],
  );
  if (rows.length === 0) return;

  const combined = rows
    .map((row) => {
      const segment = row.raw_segment_text?.trim();
      if (segment) return segment;
      return formatRawSetText(
        row.weight_logged != null ? Number(row.weight_logged) : null,
        row.reps != null ? Number(row.reps) : null,
        row.weight_unit,
      );
    })
    .join(" / ");

  await client.query(
    `UPDATE workout_sets
     SET raw_set_text = $3, updated_at = now()
     WHERE workout_exercise_id = $1::uuid AND set_number = $2 AND segment_index < 10000`,
    [workoutExerciseId, setNumber, combined],
  );
}
