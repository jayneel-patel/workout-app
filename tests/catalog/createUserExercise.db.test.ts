/**
 * Integration: create a movement the user typed.
 * Skips when DATABASE_URL is unreachable.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import type { PoolClient } from "pg";
import { loadProjectEnv } from "../../src/lib/db/env";
import { createUserExercise } from "../../src/lib/catalog/createUserExercise";

loadProjectEnv();

const dbUrl = process.env.DATABASE_URL;
const client = dbUrl ? new pg.Client({ connectionString: dbUrl }) : null;
const asPool = () => client as unknown as PoolClient;
let dbReady = false;
let userId = "";

beforeAll(async () => {
  if (!client) return;
  try {
    await client.connect();
    await client.query("SELECT 1");
    userId = randomUUID();
    await client.query(
      `INSERT INTO users (id, display_name, preferred_weight_unit, timezone)
       VALUES ($1::uuid, $2, 'lb', 'America/New_York')`,
      [userId, `test-move-create-${userId.slice(0, 8)}`],
    );
    dbReady = true;
  } catch {
    dbReady = false;
  }
});

afterAll(async () => {
  if (!client || !dbReady) {
    await client?.end().catch(() => undefined);
    return;
  }
  await client.query(`DELETE FROM exercise_aliases WHERE user_id = $1::uuid`, [userId]);
  await client.query(`DELETE FROM exercises WHERE user_id = $1::uuid`, [userId]);
  await client.query(`DELETE FROM users WHERE id = $1::uuid`, [userId]);
  await client.end();
});

describe("createUserExercise", () => {
  it("creates a new movement and reuses the same name", async () => {
    if (!dbReady || !client) return;
    const created = await createUserExercise(asPool(), userId, "  Landmine Press  ");
    expect(created.created).toBe(true);
    expect(created.name).toBe("Landmine Press");

    const again = await createUserExercise(asPool(), userId, "landmine press");
    expect(again.created).toBe(false);
    expect(again.id).toBe(created.id);
  });

  it("rejects a blank name", async () => {
    if (!dbReady || !client) return;
    await expect(createUserExercise(asPool(), userId, " ")).rejects.toThrow(/movement name/i);
  });
});
