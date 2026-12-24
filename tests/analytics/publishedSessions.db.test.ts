/**
 * Published sessions logged in the app, and later imports that were never signed off,
 * still belong on the progress charts. Drafts stay out.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { loadStrengthPoints } from "../../src/lib/analytics/loadSegments";
import { loadProjectEnv } from "../../src/lib/db/env";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";
let exerciseId = "";

async function insertWorkout(
  status: string,
  source: string,
  batchId: string | null,
  performedOn: string,
  recordId: string | null = null,
) {
  const workout = await client!.query<{ id: string }>(
    `INSERT INTO workouts (
       user_id, performed_on, session_ordinal, date_certainty, original_date_text,
       title_raw, status, source, review_state, import_batch_id, raw_import_record_id
     ) VALUES (
       $1::uuid, $2::date, 1, 'explicit_year', $2,
       'Test', $3::workout_status, $4::workout_source, 'auto_accepted', $5::uuid, $6::uuid
     ) RETURNING id::text`,
    [userId, performedOn, status, source, batchId, recordId],
  );
  const workoutId = workout.rows[0]!.id;
  const block = await client!.query<{ id: string }>(
    `INSERT INTO workout_exercises (
       workout_id, exercise_id, exercise_order, original_label, qualifiers, resolution
     ) VALUES ($1::uuid, $2::uuid, 1, 'Test Bench', '{}', 'user_created')
     RETURNING id::text`,
    [workoutId, exerciseId],
  );
  await client!.query(
    `INSERT INTO workout_sets (
       workout_exercise_id, set_number, segment_index, segment_kind, set_type,
       weight_logged, weight_kind, weight_unit, weight_basis, reps,
       raw_set_text, raw_segment_text, source_line
     ) VALUES (
       $1::uuid, 1, 1, 'main', 'working',
       135, 'external', 'lb', 'total', 5,
       '135 x 5', '135 x 5', 1
     )`,
    [block.rows[0]!.id],
  );
  return workoutId;
}

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-analytics-${userId.slice(0, 8)}`],
    );
    const exercise = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Test Bench', 'chest') RETURNING id::text`,
      [userId],
    );
    exerciseId = exercise.rows[0]!.id;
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
    await client.query(`DELETE FROM import_batches WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  } finally {
    await client.end();
  }
});

describe.skipIf(!dbUrl)("published sessions in analytics", () => {
  it("includes an app session and an unsigned import, and skips a draft", async () => {
    if (!client || !dbReady) return;

    await insertWorkout("completed_as_prescribed", "template", null, "2026-12-22");

    const batch = await client.query<{ id: string }>(
      `INSERT INTO import_batches (
         user_id, source_type, file_name, file_sha256, file_size_bytes, line_count,
         parser_name, parser_version, status, validation_status
       ) VALUES (
         $1::uuid, 'notes_text', 'later-notes.txt', $2, 4, 1,
         'notes', 'test', 'committed', 'not_run'
       ) RETURNING id::text`,
      [userId, "a".repeat(64)],
    );
    const record = await client.query<{ id: string }>(
      `INSERT INTO raw_import_records (
         import_batch_id, record_kind, record_index, start_line, end_line,
         raw_text, raw_text_sha256, parse_status, parsed_snapshot
       ) VALUES (
         $1::uuid, 'session', 1, 1, 1,
         'note', $2, 'clean', '{}'::jsonb
       ) RETURNING id::text`,
      [batch.rows[0]!.id, "b".repeat(64)],
    );
    await insertWorkout("historical_unclassified", "import", batch.rows[0]!.id, "2026-12-10", record.rows[0]!.id);

    await insertWorkout("in_progress", "template", null, "2026-12-08");

    const points = await loadStrengthPoints(asPool(), userId, { since: "2026-01-01", until: "2026-12-31" });
    const dates = points.map((point) => point.performedOn).sort();
    expect(dates).toEqual(["2026-12-10", "2026-12-22"]);
  });
});
