/** Public workout URLs use ISO dates so you can type/search them manually. */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_ORDINAL = /^(\d{4}-\d{2}-\d{2})(?:-(\d+))?$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isIsoDate(value: string): boolean {
  return ISO_DATE.test(value);
}

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** `/workouts/2026-12-07` or `/workouts/2026-12-07-2` when ordinal > 1 */
export function workoutPath(performedOn: string, sessionOrdinal = 1): string {
  if (sessionOrdinal > 1) return `/workouts/${performedOn}-${sessionOrdinal}`;
  return `/workouts/${performedOn}`;
}

export function parseWorkoutParam(param: string):
  | { kind: "date"; performedOn: string; sessionOrdinal: number }
  | { kind: "uuid"; id: string }
  | { kind: "invalid" } {
  if (isUuid(param)) return { kind: "uuid", id: param };
  const m = param.match(ISO_DATE_ORDINAL);
  if (!m) return { kind: "invalid" };
  const performedOn = m[1]!;
  const sessionOrdinal = m[2] ? Number(m[2]) : 1;
  if (!Number.isFinite(sessionOrdinal) || sessionOrdinal < 1) return { kind: "invalid" };
  // Reject nonsense calendar dates lightly
  if (Number.isNaN(Date.parse(`${performedOn}T00:00:00Z`))) return { kind: "invalid" };
  return { kind: "date", performedOn, sessionOrdinal };
}

export function todayIso(timeZone = "America/New_York"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
