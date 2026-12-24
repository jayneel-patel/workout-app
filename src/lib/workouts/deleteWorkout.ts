import type pg from "pg";
import { invalidateUserHistoryCache } from "../sessions/historyCache";

export async function deleteWorkout(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<{ performedOn: string; historyPath: string } | null> {
  const { rows } = await client.query<{ performed_on: string }>(
    `SELECT performed_on::text
     FROM workouts
     WHERE id = $1::uuid AND user_id = $2::uuid AND status <> 'skipped'`,
    [workoutId, userId],
  );
  const row = rows[0];
  if (!row) return null;

  await client.query(
    `DELETE FROM progress_milestones
     WHERE source_set_id IN (
       SELECT ws.id
       FROM workout_sets ws
       JOIN workout_exercises we ON we.id = ws.workout_exercise_id
       WHERE we.workout_id = $1::uuid
     )`,
    [workoutId],
  );
  await client.query(
    `UPDATE raw_import_lines
     SET committed_set_id = NULL,
         committed_cardio_id = NULL,
         committed_workout_exercise_id = NULL,
         updated_at = now()
     WHERE committed_workout_exercise_id IN (
       SELECT id FROM workout_exercises WHERE workout_id = $1::uuid
     )
        OR committed_set_id IN (
       SELECT ws.id
       FROM workout_sets ws
       JOIN workout_exercises we ON we.id = ws.workout_exercise_id
       WHERE we.workout_id = $1::uuid
     )
        OR committed_cardio_id IN (
       SELECT id FROM cardio_entries WHERE workout_id = $1::uuid
     )`,
    [workoutId],
  );
  await client.query(
    `UPDATE raw_import_records SET workout_id = NULL, updated_at = now()
     WHERE workout_id = $1::uuid`,
    [workoutId],
  );
  await client.query(`DELETE FROM workouts WHERE id = $1::uuid AND user_id = $2::uuid`, [workoutId, userId]);
  invalidateUserHistoryCache(userId);
  return {
    performedOn: row.performed_on,
    historyPath: `/workouts?month=${row.performed_on.slice(0, 7)}`,
  };
}
