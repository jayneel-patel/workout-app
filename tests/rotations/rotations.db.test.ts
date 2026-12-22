/**
 * Integration: seed, read, and advance a rotation on local Docker Postgres.
 * Skips when DATABASE_URL is unreachable.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { loadProjectEnv } from "../../src/lib/db/env";
import {
  advanceRotationAfterPublish,
  ensureActiveRotation,
  loadActiveRotation,
} from "../../src/lib/rotations/rotations";
import { suggestRotationVariety } from "../../src/lib/rotations/variety";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";
let backId = "";
let chestId = "";
let exerciseId = "";
let variantA = "";
let variantB = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    await client.query("SELECT 1 FROM training_rotations LIMIT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-rotation-${userId.slice(0, 8)}`],
    );
    const exercise = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Row', 'lats') RETURNING id::text`,
      [userId],
    );
    exerciseId = exercise.rows[0]!.id;
    const a = await client.query<{ id: string }>(
      `INSERT INTO exercise_variants (user_id, exercise_id, name)
       VALUES ($1::uuid, $2::uuid, 'Cable') RETURNING id::text`,
      [userId, exerciseId],
    );
    const b = await client.query<{ id: string }>(
      `INSERT INTO exercise_variants (user_id, exercise_id, name)
       VALUES ($1::uuid, $2::uuid, 'Barbell') RETURNING id::text`,
      [userId, exerciseId],
    );
    variantA = a.rows[0]!.id;
    variantB = b.rows[0]!.id;

    const back = await client.query<{ id: string }>(
      `INSERT INTO workout_templates (user_id, name) VALUES ($1::uuid, 'Biceps, Back') RETURNING id::text`,
      [userId],
    );
    const chest = await client.query<{ id: string }>(
      `INSERT INTO workout_templates (user_id, name) VALUES ($1::uuid, 'Chest, Triceps') RETURNING id::text`,
      [userId],
    );
    backId = back.rows[0]!.id;
    chestId = chest.rows[0]!.id;
    await client.query(
      `INSERT INTO workout_template_exercises (template_id, position, exercise_id, variant_id, default_sets)
       VALUES ($1::uuid, 1, $2::uuid, $3::uuid, 3), ($4::uuid, 1, $2::uuid, $3::uuid, 3)`,
      [backId, exerciseId, variantA, chestId],
    );

    const mondays = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"];
    const tuesdays = ["2026-11-03", "2026-11-10", "2026-11-17", "2026-11-24", "2026-12-01", "2026-12-08"];
    for (const [index, day] of mondays.entries()) {
      const workout = await client.query<{ id: string }>(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state, template_id, counts_toward_rotation
         ) VALUES (
           $1::uuid, $2::date, 1, 'explicit_year', $2, 'Biceps, Back',
           'completed_as_prescribed', 'manual', 'reviewed', $3::uuid, true
         ) RETURNING id::text`,
        [userId, day, backId],
      );
      await client.query(
        `INSERT INTO workout_exercises (
           workout_id, exercise_id, variant_id, exercise_order, original_label, resolution
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, 1, 'Test Row', 'user_created')`,
        [workout.rows[0]!.id, exerciseId, index === mondays.length - 1 ? variantA : variantB],
      );
    }
    for (const day of tuesdays) {
      await client.query(
        `INSERT INTO workouts (
           user_id, performed_on, session_ordinal, date_certainty, original_date_text,
           title_raw, status, source, review_state, template_id, counts_toward_rotation
         ) VALUES (
           $1::uuid, $2::date, 1, 'explicit_year', $2, 'Chest, Triceps',
           'completed_as_prescribed', 'manual', 'reviewed', $3::uuid, true
         )`,
        [userId, day, chestId],
      );
    }
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !userId) return;
  try {
    await client.query(`DELETE FROM training_rotation_steps WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM training_rotations WHERE user_id = $1::uuid`, [userId]);
    await client.query(
      `DELETE FROM workout_exercises WHERE workout_id IN (SELECT id FROM workouts WHERE user_id = $1::uuid)`,
      [userId],
    );
    await client.query(`DELETE FROM workouts WHERE user_id = $1::uuid`, [userId]);
    await client.query(
      `DELETE FROM workout_template_exercises WHERE template_id IN (
         SELECT id FROM workout_templates WHERE user_id = $1::uuid
       )`,
      [userId],
    );
    await client.query(`DELETE FROM workout_templates WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercise_variants WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  } finally {
    await client.end();
  }
});

describe.skipIf(!dbUrl)("training rotation", () => {
  it("seeds a weekday split and suggests Monday's plan", async () => {
    if (!client || !dbReady) return;
    const rotation = await ensureActiveRotation(asPool(), userId, { asOf: "2026-12-14" });
    expect(rotation?.mode).toBe("weekday");
    expect(rotation?.today?.templateName).toBe("Biceps, Back");
    expect(rotation?.week.find((d) => d.weekday === 1)?.label).toBe("Biceps, Back");
  });

  it("moves the weekday pointer after a published session", async () => {
    if (!client || !dbReady) return;
    const workout = await client.query<{ id: string }>(
      `INSERT INTO workouts (
         user_id, performed_on, session_ordinal, date_certainty, original_date_text,
         title_raw, status, source, review_state, template_id, counts_toward_rotation
       ) VALUES (
         $1::uuid, '2026-12-14', 1, 'explicit_year', '2026-12-14', 'Biceps, Back',
         'completed_as_prescribed', 'template', 'reviewed', $2::uuid, true
       ) RETURNING id::text`,
      [userId, backId],
    );
    await advanceRotationAfterPublish(asPool(), userId, workout.rows[0]!.id, "completed_as_prescribed");
    const rotation = await loadActiveRotation(asPool(), userId, { asOf: "2026-12-15" });
    expect(rotation?.today?.templateName).toBe("Chest, Triceps");
    const chestStep = rotation?.steps.find((s) => s.templateId === chestId);
    expect(rotation?.currentPosition).toBe(chestStep?.position);
  });

  it("suggests the setup that was not used last time", async () => {
    if (!client || !dbReady) return;
    const choices = await suggestRotationVariety(asPool(), userId, backId, "Biceps, Back");
    expect(choices[0]?.variantId).toBe(variantB);
    expect(choices[0]?.previousVariantName).toBe("Cable");
  });
});
