export type MilestoneType =
  | "weight_pr"
  | "reps_at_weight_pr"
  | "e1rm_pr"
  | "session_volume_pr"
  | "round_weight"
  | "rep_pr";

export interface StrengthPoint {
  setId: string;
  performedOn: string;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  implement: string | null;
  angle: string | null;
  attachment: string | null;
  stance: string | null;
  grip: string | null;
  weight: number | null;
  reps: number | null;
  weightUnit: string;
  weightKind: string;
  e1rmEstimated: number | null;
  volume: number | null;
}

export interface PersonalRecord {
  kind: "weight" | "e1rm" | "reps" | "reps_at_weight";
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  value: number;
  secondaryValue: number | null;
  weightUnit: string | null;
  achievedOn: string;
  setId: string;
  /** Like-for-like key: exercise + variant (null variant = unscoped) */
  comparabilityKey: string;
}

export interface PlateauFlag {
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  metric: "e1rm" | "weight";
  lastPrOn: string;
  daysSincePr: number;
  sessionsSincePr: number;
  bestValue: number;
  recentBest: number;
  weightUnit: string | null;
}

export interface Milestone {
  type: MilestoneType;
  exerciseId: string | null;
  exerciseName: string | null;
  variantId: string | null;
  variantName: string | null;
  achievedOn: string;
  value: number;
  secondaryValue: number | null;
  weightUnit: string | null;
  sourceSetId: string;
  label: string;
}

export interface SeriesPoint {
  date: string;
  bestWeight: number | null;
  bestE1rm: number | null;
  sessionVolume: number | null;
}

export function comparabilityKey(exerciseId: string, variantId: string | null): string {
  return `${exerciseId}::${variantId ?? "default"}`;
}
