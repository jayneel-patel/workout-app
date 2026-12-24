import type pg from "pg";
import { formatCardioBout, formatCardioSummary, type CardioBout } from "../workouts/cardio";
import { getPool } from "./client";
import { LOCAL_SEED_USER_ID } from "./seed";

export interface AppStats {
  workouts: number;
  sets: number;
  exercises: number;
  batches: number;
  lastWorkoutOn: string | null;
}

export interface ImportBatchRow {
  importBatchId: string;
  fileName: string;
  fileSha256: string;
  lineCount: number;
  status: string;
  validationStatus: string;
  rawLineRows: number;
  rawRecordRows: number;
  workoutRows: number;
  committedAt: string | null;
}

/** Phase 1: read the local seed profile until Auth lands. */
export async function getSeedUserStats(userId = LOCAL_SEED_USER_ID): Promise<AppStats> {
  const pool = getPool();
  const { rows } = await pool.query<{
    workouts: string;
    sets: string;
    exercises: string;
    batches: string;
    last_workout_on: string | null;
  }>(
    `SELECT
       (SELECT count(*)::text FROM workouts
         WHERE user_id = $1::uuid
           AND status IN ('historical_unclassified', 'completed_as_prescribed', 'modified', 'supplemental')) AS workouts,
       (SELECT count(*)::text FROM workout_sets ws
          JOIN workout_exercises we ON we.id = ws.workout_exercise_id
          JOIN workouts w ON w.id = we.workout_id
         WHERE w.user_id = $1::uuid AND we.skipped_at IS NULL) AS sets,
       (SELECT count(*)::text FROM exercises WHERE user_id = $1::uuid) AS exercises,
       (SELECT count(*)::text FROM import_batches
         WHERE user_id = $1::uuid AND status = 'committed') AS batches,
       (SELECT max(performed_on)::text FROM workouts
         WHERE user_id = $1::uuid
           AND status IN ('historical_unclassified', 'completed_as_prescribed', 'modified', 'supplemental')) AS last_workout_on`,
    [userId],
  );
  const r = rows[0]!;
  return {
    workouts: Number(r.workouts),
    sets: Number(r.sets),
    exercises: Number(r.exercises),
    batches: Number(r.batches),
    lastWorkoutOn: r.last_workout_on,
  };
}

export async function listImportBatches(userId = LOCAL_SEED_USER_ID): Promise<ImportBatchRow[]> {
  const pool = getPool();
  const { rows } = await pool.query<{
    import_batch_id: string;
    file_name: string;
    file_sha256: string;
    line_count: number;
    status: string;
    validation_status: string;
    raw_line_rows: string;
    raw_record_rows: string;
    workout_rows: string;
    committed_at: Date | null;
  }>(
    `SELECT
       r.import_batch_id::text,
       r.file_name,
       r.file_sha256,
       r.line_count,
       r.status::text,
       r.validation_status::text,
       r.raw_line_rows::text,
       r.raw_record_rows::text,
       r.workout_rows::text,
       b.committed_at
     FROM v_import_reconciliation r
     JOIN import_batches b ON b.id = r.import_batch_id
     WHERE r.user_id = $1::uuid
     ORDER BY b.created_at`,
    [userId],
  );
  return rows.map((r) => ({
    importBatchId: r.import_batch_id,
    fileName: r.file_name,
    fileSha256: r.file_sha256,
    lineCount: r.line_count,
    status: r.status,
    validationStatus: r.validation_status,
    rawLineRows: Number(r.raw_line_rows),
    rawRecordRows: Number(r.raw_record_rows),
    workoutRows: Number(r.workout_rows),
    committedAt: r.committed_at ? r.committed_at.toISOString() : null,
  }));
}

export async function tryDb<T>(fn: () => Promise<T>): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}

export interface WorkoutListItem {
  id: string;
  performedOn: string;
  sessionOrdinal: number;
  titleRaw: string | null;
  gymName: string | null;
  exerciseCount: number;
  setCount: number;
  status?: string;
  cardioSummary?: string | null;
}

export interface GymRow {
  id: string;
  name: string;
  workoutCount: number;
  variants: string[];
}

export interface VariantRow {
  id: string;
  name: string;
  exerciseName: string;
  weightUnit: string | null;
  comparabilityGroup: string | null;
  uses: number;
}

export interface WorkoutDetail {
  id: string;
  performedOn: string;
  sessionOrdinal: number;
  titleRaw: string | null;
  status: string;
  originalDateText: string;
  locationRaw: string[] | null;
  gymName: string | null;
    exercises: {
      id: string;
      order: number;
      label: string;
      exerciseName: string;
      variantName: string | null;
      supersetGroupId: string | null;
      cardio: string[];
      sets: {
      setNumber: number;
      segmentIndex: number;
      segmentKind: string;
      weightLogged: number | null;
      weightKind: string;
      reps: number | null;
      rawSetText: string;
      side: string | null;
      grip: string | null;
    }[];
  }[];
}

export async function listRecentWorkouts(
  userId = LOCAL_SEED_USER_ID,
  limit = 40,
): Promise<WorkoutListItem[]> {
  const pool = getPool();
  const { rows } = await pool.query<{
    id: string;
    performed_on: string;
    session_ordinal: number;
    title_raw: string | null;
    gym_name: string | null;
    exercise_count: string;
    set_count: string;
  }>(
    `SELECT w.id::text,
            w.performed_on::text,
            w.session_ordinal,
            w.title_raw,
            g.name AS gym_name,
            count(DISTINCT we.id)::text AS exercise_count,
            count(ws.id)::text AS set_count
     FROM workouts w
     LEFT JOIN gyms g ON g.id = w.gym_id
     LEFT JOIN workout_exercises we ON we.workout_id = w.id AND we.skipped_at IS NULL
     LEFT JOIN workout_sets ws ON ws.workout_exercise_id = we.id
     WHERE w.user_id = $1::uuid
       AND w.status IN (
         'historical_unclassified',
         'completed_as_prescribed',
         'modified',
         'supplemental'
       )
     GROUP BY w.id, w.performed_on, w.session_ordinal, w.title_raw, g.name
     ORDER BY w.performed_on DESC, w.session_ordinal DESC
     LIMIT $2`,
    [userId, limit],
  );
  return attachCardioSummaries(
    getPool(),
    rows.map((r) => ({
      id: r.id,
      performedOn: r.performed_on,
      sessionOrdinal: r.session_ordinal,
      titleRaw: r.title_raw,
      gymName: r.gym_name,
      exerciseCount: Number(r.exercise_count),
      setCount: Number(r.set_count),
    })),
  );
}

/** Workouts in `[from, to)` — History loads one calendar month at a time, including drafts. */
export async function listWorkoutsInRange(
  userId: string,
  from: string,
  toExclusive: string,
  db: Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query"> = getPool(),
): Promise<WorkoutListItem[]> {
  const { rows } = await db.query<{
    id: string;
    performed_on: string;
    session_ordinal: number;
    title_raw: string | null;
    gym_name: string | null;
    status: string;
    exercise_count: string;
    set_count: string;
  }>(
    `SELECT w.id::text,
            w.performed_on::text,
            w.session_ordinal,
            w.title_raw,
            w.status::text,
            g.name AS gym_name,
            count(DISTINCT we.id)::text AS exercise_count,
            count(ws.id)::text AS set_count
     FROM workouts w
     LEFT JOIN gyms g ON g.id = w.gym_id
     LEFT JOIN workout_exercises we ON we.workout_id = w.id AND we.skipped_at IS NULL
     LEFT JOIN workout_sets ws ON ws.workout_exercise_id = we.id
     WHERE w.user_id = $1::uuid
       AND w.performed_on >= $2::date
       AND w.performed_on < $3::date
       AND w.status IN (
         'planned',
         'in_progress',
         'historical_unclassified',
         'completed_as_prescribed',
         'modified',
         'supplemental'
       )
     GROUP BY w.id, w.performed_on, w.session_ordinal, w.title_raw, w.status, g.name
     ORDER BY w.performed_on ASC, w.session_ordinal ASC`,
    [userId, from, toExclusive],
  );
  return attachCardioSummaries(
    db,
    rows.map((r) => ({
      id: r.id,
      performedOn: r.performed_on,
      sessionOrdinal: r.session_ordinal,
      titleRaw: r.title_raw,
      gymName: r.gym_name,
      exerciseCount: Number(r.exercise_count),
      setCount: Number(r.set_count),
      status: r.status,
    })),
  );
}

async function attachCardioSummaries(
  db: Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">,
  workouts: WorkoutListItem[],
): Promise<WorkoutListItem[]> {
  if (!workouts.length) return workouts;
  const { rows } = await db.query<{
    workout_id: string;
    activity: string;
    duration_minutes: string | null;
    distance_miles: string | null;
    incline_setting: string | null;
    speed_setting: string | null;
    speed_unit: string | null;
  }>(
    `SELECT workout_id::text, activity, duration_minutes::text, distance_miles::text,
            incline_setting::text, speed_setting::text, speed_unit::text
     FROM cardio_entries
     WHERE workout_id = ANY($1::uuid[]) AND NOT is_total_summary
     ORDER BY bout_index`,
    [workouts.map((workout) => workout.id)],
  );
  const byWorkout = new Map<string, CardioBout[]>();
  for (const row of rows) {
    const list = byWorkout.get(row.workout_id) ?? [];
    list.push({
      activity: row.activity,
      durationMinutes: row.duration_minutes != null ? Number(row.duration_minutes) : null,
      distanceMiles: row.distance_miles != null ? Number(row.distance_miles) : null,
      inclineSetting: row.incline_setting != null ? Number(row.incline_setting) : null,
      speedSetting: row.speed_setting != null ? Number(row.speed_setting) : null,
      speedUnit: row.speed_unit,
    });
    byWorkout.set(row.workout_id, list);
  }
  return workouts.map((workout) => ({
    ...workout,
    cardioSummary: formatCardioSummary(byWorkout.get(workout.id) ?? []),
  }));
}

export async function listGyms(userId = LOCAL_SEED_USER_ID): Promise<GymRow[]> {
  const pool = getPool();
  const { rows } = await pool.query<{
    id: string;
    name: string;
    workout_count: string;
    variants: string[];
  }>(
    `SELECT g.id::text,
            g.name,
            count(DISTINCT w.id)::text AS workout_count,
            g.location_text_variants AS variants
     FROM gyms g
     LEFT JOIN workouts w ON w.gym_id = g.id
     WHERE g.user_id = $1::uuid
     GROUP BY g.id, g.name, g.location_text_variants
     ORDER BY count(DISTINCT w.id) DESC, g.name`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    workoutCount: Number(r.workout_count),
    variants: r.variants ?? [],
  }));
}

export async function listTopVariants(
  userId = LOCAL_SEED_USER_ID,
  limit = 40,
): Promise<VariantRow[]> {
  const pool = getPool();
  const { rows } = await pool.query<{
    id: string;
    name: string;
    exercise_name: string;
    weight_unit: string | null;
    comparability_group: string | null;
    uses: string;
  }>(
    `SELECT v.id::text,
            v.name,
            e.canonical_name AS exercise_name,
            v.weight_unit::text,
            v.comparability_group,
            count(we.id)::text AS uses
     FROM exercise_variants v
     JOIN exercises e ON e.id = v.exercise_id
     LEFT JOIN workout_exercises we ON we.variant_id = v.id
     WHERE v.user_id = $1::uuid
     GROUP BY v.id, v.name, e.canonical_name, v.weight_unit, v.comparability_group
     ORDER BY count(we.id) DESC, e.canonical_name, v.name
     LIMIT $2`,
    [userId, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    exerciseName: r.exercise_name,
    weightUnit: r.weight_unit,
    comparabilityGroup: r.comparability_group,
    uses: Number(r.uses),
  }));
}

export async function resolveWorkoutId(
  userId: string,
  performedOn: string,
  sessionOrdinal = 1,
): Promise<string | null> {
  const pool = getPool();
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid AND performed_on = $2::date AND session_ordinal = $3
       AND status IN (
         'planned',
         'in_progress',
         'historical_unclassified',
         'completed_as_prescribed',
         'modified',
         'supplemental'
       )
     LIMIT 1`,
    [userId, performedOn, sessionOrdinal],
  );
  return rows[0]?.id ?? null;
}

/** Resolve exercise by UUID or URL slug (e.g. bench-press). */
export async function resolveExerciseId(
  userId: string,
  idOrSlug: string,
): Promise<{ id: string; canonicalName: string } | null> {
  const pool = getPool();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug)) {
    const { rows } = await pool.query<{ id: string; canonical_name: string }>(
      `SELECT id::text, canonical_name FROM exercises
       WHERE user_id = $1::uuid AND id = $2::uuid AND archived_at IS NULL`,
      [userId, idOrSlug],
    );
    return rows[0] ? { id: rows[0].id, canonicalName: rows[0].canonical_name } : null;
  }

  const slug = idOrSlug.toLowerCase();
  const { rows } = await pool.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL
       AND trim(both '-' from regexp_replace(lower(canonical_name), '[^a-z0-9]+', '-', 'g')) = $2
     ORDER BY canonical_name
     LIMIT 1`,
    [userId, slug],
  );
  return rows[0] ? { id: rows[0].id, canonicalName: rows[0].canonical_name } : null;
}

export async function getWorkoutDetail(
  workoutId: string,
  userId = LOCAL_SEED_USER_ID,
): Promise<WorkoutDetail | null> {
  const pool = getPool();
  const { rows: head } = await pool.query<{
    id: string;
    performed_on: string;
    session_ordinal: number;
    title_raw: string | null;
    status: string;
    original_date_text: string;
    location_raw: string[] | null;
    gym_name: string | null;
  }>(
    `SELECT w.id::text, w.performed_on::text, w.session_ordinal, w.title_raw, w.status::text,
            w.original_date_text, w.location_raw, g.name AS gym_name
     FROM workouts w
     LEFT JOIN gyms g ON g.id = w.gym_id
     WHERE w.id = $1::uuid AND w.user_id = $2::uuid`,
    [workoutId, userId],
  );
  if (!head[0]) return null;

  const { rows: exercises } = await pool.query<{
    id: string;
    exercise_order: number;
    original_label: string;
    canonical_name: string;
    variant_name: string | null;
    superset_group_id: string | null;
  }>(
    `SELECT we.id::text, we.exercise_order, we.original_label, e.canonical_name,
            v.name AS variant_name, we.superset_group_id::text
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     WHERE we.workout_id = $1::uuid
       AND we.skipped_at IS NULL
     ORDER BY we.exercise_order`,
    [workoutId],
  );

  const detail: WorkoutDetail = {
    id: head[0].id,
    performedOn: head[0].performed_on,
    sessionOrdinal: head[0].session_ordinal,
    status: head[0].status,
    titleRaw: head[0].title_raw,
    originalDateText: head[0].original_date_text,
    locationRaw: head[0].location_raw,
    gymName: head[0].gym_name,
    exercises: [],
  };

  for (const ex of exercises) {
    const { rows: sets } = await pool.query<{
      set_number: number;
      segment_index: number;
      segment_kind: string;
      weight_logged: string | null;
      weight_kind: string;
      reps: string | null;
      raw_set_text: string;
      side: string | null;
      grip: string | null;
    }>(
      `SELECT set_number, segment_index, segment_kind::text,
              weight_logged::text, weight_kind::text, reps::text,
              raw_set_text, side::text, grip::text
       FROM workout_sets
       WHERE workout_exercise_id = $1::uuid
       ORDER BY set_number, segment_index`,
      [ex.id],
    );
    detail.exercises.push({
      id: ex.id,
      order: ex.exercise_order,
      label: ex.original_label,
      exerciseName: ex.canonical_name,
      variantName: ex.variant_name,
      supersetGroupId: ex.superset_group_id,
      cardio: [],
      sets: sets.map((s) => ({
        setNumber: s.set_number,
        segmentIndex: s.segment_index,
        segmentKind: s.segment_kind,
        weightLogged: s.weight_logged != null ? Number(s.weight_logged) : null,
        weightKind: s.weight_kind,
        reps: s.reps != null ? Number(s.reps) : null,
        rawSetText: s.raw_set_text,
        side: s.side,
        grip: s.grip,
      })),
    });
  }

  const { rows: cardioRows } = await pool.query<{
    workout_exercise_id: string | null;
    activity: string;
    duration_minutes: string | null;
    distance_miles: string | null;
    incline_setting: string | null;
    speed_setting: string | null;
    speed_unit: string | null;
  }>(
    `SELECT workout_exercise_id::text, activity, duration_minutes::text, distance_miles::text,
            incline_setting::text, speed_setting::text, speed_unit::text
     FROM cardio_entries
     WHERE workout_id = $1::uuid AND NOT is_total_summary
     ORDER BY bout_index`,
    [workoutId],
  );
  for (const row of cardioRows) {
    const line = formatCardioBout({
      activity: row.activity,
      durationMinutes: row.duration_minutes != null ? Number(row.duration_minutes) : null,
      distanceMiles: row.distance_miles != null ? Number(row.distance_miles) : null,
      inclineSetting: row.incline_setting != null ? Number(row.incline_setting) : null,
      speedSetting: row.speed_setting != null ? Number(row.speed_setting) : null,
      speedUnit: row.speed_unit,
    });
    const exercise = detail.exercises.find((item) => item.id === row.workout_exercise_id) ?? detail.exercises[0];
    if (exercise) exercise.cardio.push(line);
  }

  return detail;
}
