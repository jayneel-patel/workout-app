export type Sex = "male" | "female" | "unspecified";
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
  if (input.sex === "unspecified") return Math.round(base - 78);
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

/** Weekly training days, from recent workouts or the profile. */
export function activityFromWeeklyDays(daysPerWeek: number): ActivityLevel {
  if (daysPerWeek <= 1) return "sedentary";
  if (daysPerWeek <= 2) return "light";
  if (daysPerWeek <= 4) return "moderate";
  if (daysPerWeek <= 6) return "active";
  return "very_active";
}

/** Each extra training day raises expenditure. 0 days is 1.2, 7 days is 1.9. */
export function activityMultiplierFromWeeklyDays(daysPerWeek: number): number {
  const days = Math.min(7, Math.max(0, daysPerWeek));
  return Math.round((1.2 + days * 0.1) * 1000) / 1000;
}

export function estimateTdeeFromWeeklyDays(bmr: number | null, daysPerWeek: number | null): number | null {
  if (bmr == null || daysPerWeek == null) return null;
  return Math.round(bmr * activityMultiplierFromWeeklyDays(daysPerWeek));
}

export function goalFromTrainingGoal(goal: string | null | undefined): CalorieGoal {
  if (goal === "fat_loss") return "cut";
  if (goal === "hypertrophy") return "gain";
  return "maintain";
}

/** Protein guide for someone who lifts. Not a required daily log. */
export function proteinGuideG(weight: number, unit: "lb" | "kg"): number {
  const lb = unit === "kg" ? weight / 0.45359237 : weight;
  return Math.round(lb * 0.8);
}

/**
 * Observed expenditure from intake and weight change.
 * Needs at least 10 paired days. Weight change uses 7700 kcal per kg.
 */
export function estimateTdeeFromLog(
  days: { calories: number | null; weightKg: number | null }[],
): number | null {
  let carried: number | null = null;
  const filled = days.map((day) => {
    if (day.weightKg != null) carried = day.weightKg;
    return { calories: day.calories, weightKg: day.weightKg ?? carried };
  });
  const paired = filled.filter((day) => day.calories != null && day.weightKg != null);
  if (paired.length < 10) return null;
  const first = paired[0]!;
  const last = paired[paired.length - 1]!;
  const span = paired.length - 1;
  if (span < 1) return null;
  const avgCalories = paired.reduce((sum, day) => sum + day.calories!, 0) / paired.length;
  const kgPerDay = (last.weightKg! - first.weightKg!) / span;
  return Math.round(avgCalories - kgPerDay * 7700);
}
