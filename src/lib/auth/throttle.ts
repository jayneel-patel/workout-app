import type pg from "pg";

const WINDOW_MINUTES = 15;
const MAX_FAILURES = 8;

export async function assertLoginAllowed(client: pg.PoolClient, identifier: string): Promise<void> {
  const { rows } = await client.query<{ failures: string }>(
    `SELECT count(*)::text AS failures
     FROM auth_login_attempts
     WHERE identifier = $1
       AND succeeded = false
       AND created_at > now() - make_interval(mins => $2::int)`,
    [identifier, WINDOW_MINUTES],
  );
  if (Number(rows[0]?.failures ?? 0) >= MAX_FAILURES) {
    throw new Error("Too many sign-in attempts. Try again in a few minutes");
  }
}

export async function recordLoginAttempt(
  client: pg.PoolClient,
  identifier: string,
  succeeded: boolean,
): Promise<void> {
  await client.query(
    `INSERT INTO auth_login_attempts (identifier, succeeded) VALUES ($1, $2)`,
    [identifier, succeeded],
  );
  await client.query(`DELETE FROM auth_login_attempts WHERE created_at < now() - interval '2 days'`);
}
