import type pg from "pg";
import { addDaysIso } from "../workouts/paths";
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

/** Remove a move from today's plan and put it on the next day's draft. */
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
  if (row.editing_from_status) {
    return { ok: false, error: "Finish or cancel this history edit before moving a move to the next day." };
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
  return placed;
}

/** From a day plan that is not started yet: add the move to the next day's draft. */
export async function movePlannedExerciseToNextDay(
  client: pg.PoolClient,
  userId: string,
  opts: { performedOn: string; exerciseId: string; variantId?: string | null },
): Promise<MoveToNextDayResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.performedOn)) {
    return { ok: false, error: "Choose a date for this plan" };
  }
  const { rows } = await client.query<{ name: string }>(
    `SELECT canonical_name AS name FROM exercises
     WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [opts.exerciseId, userId],
  );
  if (!rows[0]) return { ok: false, error: "Exercise not found" };

  return placeOnNextDay(
    client,
    userId,
    opts.performedOn,
    opts.exerciseId,
    opts.variantId ?? null,
  );
}
