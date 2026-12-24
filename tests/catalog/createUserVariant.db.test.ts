/**
 * Integration: a typed attachment is saved under one movement and reused by name.
 * Skips when DATABASE_URL is unreachable.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { createUserVariant } from "../../src/lib/catalog/createUserVariant";
import { loadProjectEnv } from "../../src/lib/db/env";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";
let exerciseId = "";
let cableId = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-attach-${userId.slice(0, 8)}`],
    );
    const ex = await client.query<{ id: string }>(
      `INSERT INTO exercises (user_id, canonical_name, primary_muscle_group)
       VALUES ($1::uuid, 'Tricep Pushdown', 'triceps') RETURNING id::text`,
      [userId],
    );
    exerciseId = ex.rows[0]!.id;
    const cable = await client.query<{ id: string }>(
      `INSERT INTO exercise_variants (user_id, exercise_id, name, implement)
       VALUES ($1::uuid, $2::uuid, 'Cable', 'cable') RETURNING id::text`,
      [userId, exerciseId],
    );
    cableId = cable.rows[0]!.id;
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !dbReady) return;
  try {
    await client.query(`DELETE FROM exercise_variants WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
    await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  } finally {
    await client.end();
  }
});

describe.skipIf(!dbUrl)("create user attachment", () => {
  it("saves a new attachment under the movement and returns the same row next time", async () => {
    if (!client || !dbReady) return;
    await client.query("BEGIN");
    try {
      const created = await createUserVariant(asPool(), userId, exerciseId, "Test Cam Handle", cableId);
      expect(created.created).toBe(true);
      expect(created.attachment).toBe("Test Cam Handle");
      expect(created.name).toContain("Test Cam Handle");
      expect(created.implement).toBe("cable");

      const again = await createUserVariant(asPool(), userId, exerciseId, "Test Cam Handle", cableId);
      expect(again.created).toBe(false);
      expect(again.id).toBe(created.id);

      const rope = await createUserVariant(asPool(), userId, exerciseId, "Rope", cableId);
      expect(rope.attachment).toBe("Rope");
      expect(rope.implement).toBe("cable");
    } finally {
      await client.query("ROLLBACK");
    }
  });
});
