import type pg from "pg";
import { addDaysIso, workoutPath } from "../workouts/paths";
import { invalidateUserHistoryCache } from "./historyCache";
import { addWorkoutExercise, skipWorkoutExercise } from "./sessionExercises";

const PUBLISHED = [
  "historical_unclassified",
  "completed_as_prescribed",
  "modified",
  "supplemental",
] as const;

export type MoveToNextDayResult =
  | {
      ok: true;
      nextDate: string;
      nextWorkoutId: string;
      sessionPath: string;
      alreadyOnNextDay: boolean;
    }
  | { ok: false; error: string };

async function publishedOnDate(
  client: pg.PoolClient,
  userId: string,
  performedOn: string,
): Promise<boolean> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on = $2::date
       AND status = ANY($3::workout_status[])
     LIMIT 1`,
    [userId, performedOn, PUBLISHED],
  );
  return Boolean(rows[0]);
}

async function ensureNextDayDraft(
  client: pg.PoolClient,
  userId: string,
  nextDate: string,
  title: string,
): Promise<{ ok: true; workoutId: string } | { ok: false; error: string }> {
  if (await publishedOnDate(client, userId, nextDate)) {
    return {
      ok: false,
      error: "The next day already has a logged workout. Open that day from History if you want to edit it.",
    };
  }

  const { rows: draftRows } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on = $2::date
       AND status IN ('planned', 'in_progress')
     ORDER BY CASE status WHEN 'in_progress' THEN 0 ELSE 1 END, session_ordinal
     LIMIT 1`,
    [userId, nextDate],
  );
  if (draftRows[0]) return { ok: true, workoutId: draftRows[0].id };

  const { rows: ordinalRows } = await client.query<{ next: string }>(
    `SELECT coalesce(max(session_ordinal), 0) + 1 AS next
     FROM workouts WHERE user_id = $1::uuid AND performed_on = $2::date`,
    [userId, nextDate],
  );
  const { rows: inserted } = await client.query<{ id: string }>(
    `INSERT INTO workouts (
       user_id, performed_on, session_ordinal, date_certainty, original_date_text,
       title_raw, status, source, review_state, counts_toward_rotation
     ) VALUES (
       $1::uuid, $2::date, $3, 'explicit_year', $2,
       $4, 'planned', 'manual', 'auto_accepted', true
     )
     RETURNING id::text`,
    [userId, nextDate, Number(ordinalRows[0]!.next), title],
  );
  return { ok: true, workoutId: inserted[0]!.id };
}

async function exerciseAlreadyOnDraft(
  client: pg.PoolClient,
  workoutId: string,
  exerciseId: string,
): Promise<boolean> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text FROM workout_exercises
     WHERE workout_id = $1::uuid AND exercise_id = $2::uuid AND skipped_at IS NULL
     LIMIT 1`,
    [workoutId, exerciseId],
  );
  return Boolean(rows[0]);
}

async function placeOnNextDay(
  client: pg.PoolClient,
  userId: string,
  fromDate: string,
  exerciseId: string,
  variantId: string | null,
): Promise<MoveToNextDayResult> {
  const nextDate = addDaysIso(fromDate, 1);
  const draft = await ensureNextDayDraft(client, userId, nextDate, `Moved from ${fromDate}`);
  if (!draft.ok) return draft;

  const already = await exerciseAlreadyOnDraft(client, draft.workoutId, exerciseId);
  if (!already) {
    const added = await addWorkoutExercise(client, userId, draft.workoutId, {
      exerciseId,
      variantId,
    });
    if (!added.ok) return added;
  }

  invalidateUserHistoryCache(userId);
  return {
    ok: true,
    nextDate,
    nextWorkoutId: draft.workoutId,
    sessionPath: `/session/${draft.workoutId}`,
    alreadyOnNextDay: already,
  };
}

/** Remove a movement from today's workout draft and put it on the next day's draft. */
export async function moveSessionExerciseToNextDay(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  workoutExerciseId: string,
): Promise<MoveToNextDayResult> {
  const { rows } = await client.query<{
    performed_on: string;
    editing_from_status: string | null;
    exercise_id: string;
    variant_id: string | null;
    skipped_at: string | null;
  }>(
    `SELECT w.performed_on::text, w.editing_from_status::text,
            we.exercise_id::text, we.variant_id::text,
            we.skipped_at::text
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE we.id = $1::uuid AND we.workout_id = $2::uuid AND w.user_id = $3::uuid
       AND w.status IN ('planned', 'in_progress')`,
    [workoutExerciseId, workoutId, userId],
  );
  const row = rows[0];
  if (!row) return { ok: false, error: "Exercise not found in this session" };
  if (row.skipped_at) return { ok: false, error: "Already removed" };

  const { rows: setRows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM workout_sets WHERE workout_exercise_id = $1::uuid`,
    [workoutExerciseId],
  );
  if (Number(setRows[0]?.n ?? 0) > 0) {
    return { ok: false, error: "This movement already has sets logged. Remove those sets first if you still want it tomorrow." };
  }

  const placed = await placeOnNextDay(
    client,
    userId,
    row.performed_on,
    row.exercise_id,
    row.variant_id,
  );
  if (!placed.ok) return placed;

  const skipped = await skipWorkoutExercise(
    client,
    userId,
    workoutId,
    workoutExerciseId,
    "moved_next_day",
  );
  if (!skipped.ok) return skipped;
  await discardEmptyPlannedWorkout(client, userId, workoutId);
  return placed;
}

/** A planned day with every movement removed should not stay in history or count as the latest session. */
export async function discardEmptyPlannedWorkout(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<void> {
  await client.query(
    `UPDATE workouts
     SET status = 'skipped', updated_at = now()
     WHERE id = $1::uuid
       AND user_id = $2::uuid
       AND status = 'planned'
       AND NOT EXISTS (
         SELECT 1 FROM workout_exercises we
         WHERE we.workout_id = workouts.id AND we.skipped_at IS NULL
       )
       AND NOT EXISTS (
         SELECT 1 FROM workout_sets ws
         JOIN workout_exercises we ON we.id = ws.workout_exercise_id
         WHERE we.workout_id = workouts.id
       )`,
    [workoutId, userId],
  );
  invalidateUserHistoryCache(userId);
}

/** Move a whole workout to the next day when that day is still free. */
export async function moveWorkoutToNextDay(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<{ ok: true; nextDate: string; path: string } | { ok: false; error: string }> {
  const { rows } = await client.query<{
    performed_on: string;
    status: string;
    session_ordinal: number;
  }>(
    `SELECT performed_on::text, status::text, session_ordinal
     FROM workouts
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status <> 'skipped'`,
    [workoutId, userId],
  );
  const row = rows[0];
  if (!row) return { ok: false, error: "Workout not found" };

  const nextDate = addDaysIso(row.performed_on, 1);
  const { rows: taken } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on = $2::date
       AND status <> 'skipped'
     LIMIT 1`,
    [userId, nextDate],
  );
  if (taken[0]) {
    return { ok: false, error: "The next day already has a workout or a plan. Open that day if you want to change it." };
  }

  const { rows: ordinalRows } = await client.query<{ next: string }>(
    `SELECT coalesce(max(session_ordinal), 0) + 1 AS next
     FROM workouts WHERE user_id = $1::uuid AND performed_on = $2::date`,
    [userId, nextDate],
  );
  await client.query(
    `UPDATE workouts
     SET performed_on = $2::date,
         session_ordinal = $3,
         original_date_text = $2,
         updated_at = now()
     WHERE id = $1::uuid`,
    [workoutId, nextDate, Number(ordinalRows[0]!.next)],
  );
  invalidateUserHistoryCache(userId);
  return { ok: true, nextDate, path: workoutPath(nextDate, Number(ordinalRows[0]!.next)) };
}
