import pg from "pg";
import { requireDatabaseUrl } from "./env";

const globalForPg = globalThis as typeof globalThis & { __workoutPgPool?: pg.Pool };

/** Shared Pool for scripts, commit service, and Next.js server. Safe to call repeatedly. */
export function getPool(): pg.Pool {
  if (!globalForPg.__workoutPgPool) {
    globalForPg.__workoutPgPool = new pg.Pool({
      connectionString: requireDatabaseUrl(),
      // Supabase / Neon poolers prefer fewer idle clients in serverless.
      max: process.env.VERCEL ? 1 : 10,
      idleTimeoutMillis: process.env.VERCEL ? 5_000 : 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return globalForPg.__workoutPgPool;
}

export async function withClient<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  return withClient(async (client) => {
    await client.query("BEGIN");
    try {
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  });
}

export async function closePool(): Promise<void> {
  if (globalForPg.__workoutPgPool) {
    await globalForPg.__workoutPgPool.end();
    globalForPg.__workoutPgPool = undefined;
  }
}
