/**
 * Analytics / charts only use signed-off history from this date forward.
 * Pre-2025 imports stay in the DB for migration practice and failure-point discovery.
 */
export const ANALYTICS_FLOOR_DATE = "2025-01-01";

export function clampToAnalyticsFloor(isoDate: string | null | undefined): string {
  if (!isoDate) return ANALYTICS_FLOOR_DATE;
  return isoDate < ANALYTICS_FLOOR_DATE ? ANALYTICS_FLOOR_DATE : isoDate;
}
