/** Draft sessions live on Train only — not in History until published. */
export const DRAFT_WORKOUT_STATUSES = ["planned", "in_progress"] as const;

/** Finished / imported sessions that belong in History. */
export const PUBLISHED_WORKOUT_STATUSES = [
  "historical_unclassified",
  "completed_as_prescribed",
  "modified",
  "supplemental",
] as const;

export type DraftWorkoutStatus = (typeof DRAFT_WORKOUT_STATUSES)[number];
export type PublishedWorkoutStatus = (typeof PUBLISHED_WORKOUT_STATUSES)[number];

export function isDraftWorkoutStatus(status: string): boolean {
  return (DRAFT_WORKOUT_STATUSES as readonly string[]).includes(status);
}

export function isPublishedWorkoutStatus(status: string): boolean {
  return (PUBLISHED_WORKOUT_STATUSES as readonly string[]).includes(status);
}
