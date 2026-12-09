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
