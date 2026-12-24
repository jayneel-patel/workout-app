/**
 * Integration: hard-delete a workout, including sets that back progress milestones.
 * Skips when DATABASE_URL is unreachable.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { loadProjectEnv } from "../../src/lib/db/env";
import { deleteWorkout } from "../../src/lib/workouts/deleteWorkout";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";
let exerciseId = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-delete-${userId.slice(0, 8)}`],
    );
    const ex = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Bench', 'chest') RETURNING id::text`,
      [userId],
    );
    exerciseId = ex.rows[0]!.id;
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !dbReady) return;
  try {
    await client.query(`DELETE FROM progress_milestones WHERE user_id = $1::uuid`, [userId]);
    await client.query(
      `DELETE FROM workout_sets WHERE workout_exercise_id IN (
         SELECT we.id FROM workout_exercises we
         JOIN workouts w ON w.id = we.workout_id WHERE w.user_id = $1::uuid
       )`,
      [userId],
    );
    await client.query(
      `DELETE FROM workout_exercises WHERE workout_id IN (SELECT id FROM workouts WHERE user_id = $1::uuid)`,
      [userId],
    );
    await client.query(`DELETE FROM workouts WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  } finally {
    await client.end();
  }
});

describe.skipIf(!dbUrl)("delete workout", () => {
  it("removes the workout, its sets, and milestones that pointed at those sets", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const workout = await client.query<{ id: string }>(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state
         ) VALUES (
           $1::uuid, '2032-02-02', 1, 'explicit_year', '2032-02-02',
           'Delete me', 'historical_unclassified', 'manual', 'auto_accepted'
         ) RETURNING id::text`,
        [userId],
      );
      const workoutId = workout.rows[0]!.id;
      const block = await client.query<{ id: string }>(
        `INSERT INTO workout_exercises (
           workout_id, exercise_id, exercise_order, original_label, qualifiers, resolution
         ) VALUES ($1::uuid, $2::uuid, 1, 'Test Bench', '{}', 'user_created')
         RETURNING id::text`,
        [workoutId, exerciseId],
      );
      const set = await client.query<{ id: string }>(
        `INSERT INTO workout_sets (
           workout_exercise_id, set_number, segment_index, segment_kind, set_type,
           weight_logged, weight_kind, weight_unit, weight_basis, reps,
           raw_set_text, raw_segment_text, source_line
         ) VALUES (
           $1::uuid, 1, 1, 'main', 'working',
           135, 'external', 'lb', 'total', 5,
           '135 x 5', '135 x 5', 1
         ) RETURNING id::text`,
        [block.rows[0]!.id],
      );
      await client.query(
        `INSERT INTO progress_milestones (
           user_id, exercise_id, milestone_type, achieved_on, value, source_set_id
         ) VALUES ($1::uuid, $2::uuid, 'weight_pr', '2032-02-02', 135, $3::uuid)`,
        [userId, exerciseId, set.rows[0]!.id],
      );

      const deleted = await deleteWorkout(asPool(), userId, workoutId);
      expect(deleted?.performedOn).toBe("2032-02-02");

      const left = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workouts WHERE id = $1::uuid`,
        [workoutId],
      );
      const milestones = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM progress_milestones WHERE user_id = $1::uuid`,
        [userId],
      );
      expect(Number(left.rows[0]!.n)).toBe(0);
      expect(Number(milestones.rows[0]!.n)).toBe(0);
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
