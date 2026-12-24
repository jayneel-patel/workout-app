/**
 * Integration: move a planned move onto the next day's draft.
 * Skips when DATABASE_URL is unreachable.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { loadProjectEnv } from "../../src/lib/db/env";
import { moveSessionExerciseToNextDay } from "../../src/lib/sessions/moveToNextDay";
import { startSessionFromTemplate } from "../../src/lib/sessions/startSession";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";
let templateId = "";
let exerciseA = "";
let exerciseB = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-move-${userId.slice(0, 8)}`],
    );
    const exA = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Bench', 'chest') RETURNING id::text`,
      [userId],
    );
    const exB = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Fly', 'chest') RETURNING id::text`,
      [userId],
    );
    exerciseA = exA.rows[0]!.id;
    exerciseB = exB.rows[0]!.id;
    const tmpl = await client.query<{ id: string }>(
      `INSERT INTO workout_templates (user_id, name) VALUES ($1::uuid, 'Test Push') RETURNING id::text`,
      [userId],
    );
    templateId = tmpl.rows[0]!.id;
    await client.query(
      `INSERT INTO workout_template_exercises (template_id, position, exercise_id, default_sets)
       VALUES ($1::uuid, 1, $2::uuid, 3), ($1::uuid, 2, $3::uuid, 3)`,
      [templateId, exerciseA, exerciseB],
    );
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !dbReady) return;
  try {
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
    await client.query(`DELETE FROM workout_template_exercises WHERE template_id = $1::uuid`, [templateId]);
    await client.query(`DELETE FROM workout_templates WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  } finally {
    await client.end();
  }
});

describe.skipIf(!dbUrl)("move to next day", () => {
  it("creates a next-day draft and removes the move from today", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const started = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2031-04-01",
        status: "planned",
      });
      const bench = started.exercises.find((ex) => ex.exerciseId === exerciseA)!;
      const moved = await moveSessionExerciseToNextDay(
        asPool(),
        userId,
        started.workoutId,
        bench.workoutExerciseId,
      );
      expect(moved.ok).toBe(true);
      if (!moved.ok) return;
      expect(moved.nextDate).toBe("2031-04-02");

      const today = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workout_exercises
         WHERE workout_id = $1::uuid AND skipped_at IS NULL`,
        [started.workoutId],
      );
      expect(Number(today.rows[0]!.n)).toBe(1);

      const next = await client.query<{ status: string; name: string }>(
        `SELECT w.status::text, e.canonical_name AS name
         FROM workouts w
         JOIN workout_exercises we ON we.workout_id = w.id AND we.skipped_at IS NULL
         JOIN exercises e ON e.id = we.exercise_id
         WHERE w.id = $1::uuid`,
        [moved.nextWorkoutId],
      );
      expect(next.rows[0]?.status).toBe("planned");
      expect(next.rows.map((r) => r.name)).toEqual(["Test Bench"]);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("appends to an existing next-day draft and refuses a logged next day", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const today = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2031-05-01",
        status: "planned",
      });
      const bench = today.exercises.find((ex) => ex.exerciseId === exerciseA)!;
      const flyMove = today.exercises.find((ex) => ex.exerciseId === exerciseB)!;
      const first = await moveSessionExerciseToNextDay(asPool(), userId, today.workoutId, bench.workoutExerciseId);
      expect(first.ok).toBe(true);
      const second = await moveSessionExerciseToNextDay(asPool(), userId, today.workoutId, flyMove.workoutExerciseId);
      expect(second.ok).toBe(true);
      if (!first.ok || !second.ok) return;
      expect(second.nextWorkoutId).toBe(first.nextWorkoutId);

      const names = await client.query<{ name: string }>(
        `SELECT e.canonical_name AS name
         FROM workout_exercises we
         JOIN exercises e ON e.id = we.exercise_id
         WHERE we.workout_id = $1::uuid AND we.skipped_at IS NULL
         ORDER BY we.exercise_order`,
        [first.nextWorkoutId],
      );
      expect(names.rows.map((r) => r.name)).toEqual(["Test Bench", "Test Fly"]);

      await client.query(
        `UPDATE workouts SET status = 'historical_unclassified' WHERE id = $1::uuid`,
        [first.nextWorkoutId],
      );
      const later = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2031-05-03",
        status: "in_progress",
      });
      await client.query(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state
         ) VALUES (
           $1::uuid, '2031-05-04', 1, 'explicit_year', '2031-05-04',
           'Already logged', 'historical_unclassified', 'manual', 'reviewed'
         )`,
        [userId],
      );
      const laterBench = later.exercises.find((ex) => ex.exerciseId === exerciseA)!;
      const blocked = await moveSessionExerciseToNextDay(
        asPool(),
        userId,
        later.workoutId,
        laterBench.workoutExerciseId,
      );
      expect(blocked.ok).toBe(false);
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("keeps a moved movement when the next day pulls in a plan", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const today = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2031-06-01",
        status: "planned",
      });
      const bench = today.exercises.find((ex) => ex.exerciseId === exerciseA)!;
      const moved = await moveSessionExerciseToNextDay(asPool(), userId, today.workoutId, bench.workoutExerciseId);
      expect(moved.ok).toBe(true);
      if (!moved.ok) return;

      const pulled = await startSessionFromTemplate(asPool(), userId, {
        templateId,
        performedOn: "2031-06-02",
        status: "planned",
      });
      expect(pulled.workoutId).toBe(moved.nextWorkoutId);
      const names = pulled.exercises.map((ex) => ex.exerciseName).sort();
      expect(names).toEqual(["Test Bench", "Test Fly"]);
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
