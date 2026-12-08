/**
 * Integration: commit + rollback against local Docker Postgres.
 * Skips when DATABASE_URL is unreachable.
 */
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { loadProjectEnv } from "../../src/lib/db/env";
import { commitNotesFile, rollbackImportBatch } from "../../src/lib/import/commitNotes";

loadProjectEnv();

const SAMPLE = `Gym Log Jan 2025

Monday
January 6, 2025
Chest
Bench Press
135 x 8
135 x 6 / 115 x 8
Cable Fly (#2)
40 x 12 / 30 x 10
`;

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
let dbReady = false;
let testUserId = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    testUserId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [testUserId, `test-import-${testUserId.slice(0, 8)}`],
    );
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !dbReady) return;
  try {
    // Aliases reference import_batches.first_seen_batch_id — clear them first.
    await client.query(`DELETE FROM exercise_aliases WHERE user_id = $1::uuid`, [testUserId]);
    await client.query(`DELETE FROM import_review_decisions WHERE user_id = $1::uuid`, [testUserId]);
    await client.query(`DELETE FROM import_batches WHERE user_id = $1::uuid`, [testUserId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [testUserId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [testUserId]);
  } finally {
    await client.end();
  }
});

describe("commitNotesFile (db)", () => {
  it.skipIf(!dbUrl)("commits raw + observed for an isolated user, then rolls back", async () => {
    if (!dbReady || !client) {
      console.warn("Skipping DB commit test — Postgres not reachable");
      return;
    }

    const buffer = Buffer.from(SAMPLE, "utf8");
    const fileName = `fixture-${createHash("sha256").update(buffer).digest("hex").slice(0, 8)}.txt`;

    const dry = await commitNotesFile({ userId: testUserId, fileName, buffer, dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.sessionsCommitted).toBe(1);
    expect(dry.batchId).toBeNull();

    const result = await commitNotesFile({ userId: testUserId, fileName, buffer });
    expect(result.batchId).toBeTruthy();
    expect(result.workoutsCreated).toBe(1);
    expect(result.setsCreated).toBeGreaterThanOrEqual(3);
    expect(result.exercisesCreated).toBeGreaterThanOrEqual(1);

    const { rows: lines } = await client.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM raw_import_lines WHERE import_batch_id = $1::uuid`,
      [result.batchId],
    );
    expect(Number(lines[0]!.cnt)).toBeGreaterThan(5);

    const { rows: workouts } = await client.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM workouts WHERE import_batch_id = $1::uuid`,
      [result.batchId],
    );
    expect(Number(workouts[0]!.cnt)).toBe(1);

    // Same file again should fail while batch is active.
    await expect(commitNotesFile({ userId: testUserId, fileName, buffer })).rejects.toThrow(/already imported/i);

    const rb = await rollbackImportBatch(result.batchId!);
    expect(rb.status).toBe("rolled_back");
    expect(rb.workoutsDeleted).toBe(1);

    const { rows: after } = await client.query<{ cnt: string }>(
      `SELECT count(*)::text AS cnt FROM workouts WHERE import_batch_id = $1::uuid`,
      [result.batchId],
    );
    expect(Number(after[0]!.cnt)).toBe(0);

    const { rows: batch } = await client.query<{ status: string }>(
      `SELECT status::text FROM import_batches WHERE id = $1::uuid`,
      [result.batchId],
    );
    expect(batch[0]!.status).toBe("rolled_back");

    // Re-import after rollback is allowed.
    const again = await commitNotesFile({ userId: testUserId, fileName, buffer });
    expect(again.workoutsCreated).toBe(1);
    await rollbackImportBatch(again.batchId!);
  }, 60_000);
});
