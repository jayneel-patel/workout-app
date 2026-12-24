/**
 * Default analytics window starts here. Pre-2025 history stays in the DB and
 * is available via the "All history" range (or any custom from-date before this).
 * Charts/PRs default to ignoring earlier data — they are not hard-deleted or
 * permanently excluded from queries when the user opts in.
 */
export const ANALYTICS_FLOOR_DATE = "2025-01-01";

/** Open lower bound when the user explicitly wants full imported history. */
export const ANALYTICS_HISTORY_OPEN = "2000-01-01";

/** Clamp to the default floor (used when applying the since-2025 preset). */
export function clampToAnalyticsFloor(isoDate: string | null | undefined): string {
  if (!isoDate) return ANALYTICS_FLOOR_DATE;
  return isoDate < ANALYTICS_FLOOR_DATE ? ANALYTICS_FLOOR_DATE : isoDate;
}

/** The 2025 floor is only for accounts that actually have older imported history. */
export async function analyticsFloorForUser(
  client: { query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }> },
  userId: string,
): Promise<string | null> {
  const { rows } = await client.query(
    `SELECT 1
     FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on < $2::date
     LIMIT 1`,
    [userId, ANALYTICS_FLOOR_DATE],
  );
  return rows.length ? ANALYTICS_FLOOR_DATE : null;
}
