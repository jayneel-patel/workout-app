export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type CalorieGoal = "cut" | "maintain" | "gain";

const ACTIVITY: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const GOAL_DELTA: Record<CalorieGoal, number> = {
  cut: -400,
  maintain: 0,
  gain: 250,
};

export function lbToKg(lb: number): number {
  return lb * 0.45359237;
}

/** Mifflin-St Jeor resting estimate. Returns null when a required input is missing. */
export function estimateBmr(input: {
  sex: Sex | null;
  ageYears: number | null;
  heightCm: number | null;
  weightKg: number | null;
}): number | null {
  if (!input.sex || input.ageYears == null || input.heightCm == null || input.weightKg == null) return null;
  if (!(input.ageYears > 0) || !(input.heightCm > 0) || !(input.weightKg > 0)) return null;
  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.ageYears;
  return Math.round(input.sex === "male" ? base + 5 : base - 161);
}

export function estimateTdee(bmr: number | null, activity: ActivityLevel | null): number | null {
  if (bmr == null || !activity) return null;
  return Math.round(bmr * ACTIVITY[activity]);
}

export function calorieTarget(tdee: number | null, goal: CalorieGoal | null): number | null {
  if (tdee == null || !goal) return null;
  return Math.max(1200, tdee + GOAL_DELTA[goal]);
}

/**
 * Observed expenditure from intake and weight change.
 * Needs at least 10 paired days. Weight change uses 7700 kcal per kg.
 */
export function estimateTdeeFromLog(
  days: { calories: number | null; weightKg: number | null }[],
): number | null {
  const paired = days.filter((day) => day.calories != null && day.weightKg != null);
  if (paired.length < 10) return null;
  const first = paired[0]!;
  const last = paired[paired.length - 1]!;
  const span = paired.length - 1;
  if (span < 1) return null;
  const avgCalories = paired.reduce((sum, day) => sum + day.calories!, 0) / paired.length;
  const kgPerDay = (last.weightKg! - first.weightKg!) / span;
  return Math.round(avgCalories - kgPerDay * 7700);
}
