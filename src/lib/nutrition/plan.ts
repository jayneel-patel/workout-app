import { addDaysIso } from "../workouts/paths";
import { lbToKg } from "./tdee";

export type GoalPhase = "cut" | "maintain" | "gain";
export type FoodGoal = "weight_loss" | "fat_loss" | "muscle" | "health" | "cut_then_build";
export type GoalIntensity = "easy" | "steady" | "faster";
export type PhaseGoal = FoodGoal;

interface PhasePlan {
  goal: FoodGoal;
  phase: GoalPhase;
  cutWeight: number | null;
  bulkWeight: number | null;
}

export const FOOD_GOALS: { id: FoodGoal; label: string; hint: string }[] = [
  { id: "weight_loss", label: "Weight loss", hint: "A calorie deficit sized to the pace you pick" },
  { id: "fat_loss", label: "Fat loss", hint: "A slower deficit, with protein kept higher" },
  { id: "muscle", label: "Muscle building", hint: "A small surplus above maintenance" },
  { id: "health", label: "All-around health", hint: "Eat around maintenance" },
  { id: "cut_then_build", label: "Cut, then build", hint: "Lose first, then add weight" },
];

export const GOAL_INTENSITIES: { id: GoalIntensity; label: string; hint: string }[] = [
  { id: "easy", label: "Easy", hint: "Slower change" },
  { id: "steady", label: "Steady", hint: "A moderate pace" },
  { id: "faster", label: "Faster", hint: "A larger daily change" },
];

export function goalNeedsIntensity(goal: FoodGoal): boolean {
  return goal !== "health";
}

export function goalNeedsCutWeight(goal: FoodGoal): boolean {
  return goal === "weight_loss" || goal === "fat_loss" || goal === "cut_then_build";
}

export function goalNeedsBulkWeight(goal: FoodGoal): boolean {
  return goal === "muscle" || goal === "cut_then_build";
}

export function startingPhase(profile: Pick<PhasePlan, "goal" | "cutWeight" | "bulkWeight">, weight: number): GoalPhase {
  if (profile.goal === "weight_loss" || profile.goal === "fat_loss") {
    return profile.cutWeight != null && weight <= profile.cutWeight + 0.4 ? "maintain" : "cut";
  }
  if (profile.goal === "muscle") {
    return profile.bulkWeight != null && weight >= profile.bulkWeight - 0.4 ? "maintain" : "gain";
  }
  if (profile.goal === "cut_then_build") {
    if (profile.cutWeight != null && weight > profile.cutWeight + 0.4) return "cut";
    if (profile.bulkWeight != null && weight < profile.bulkWeight - 0.4) return "gain";
    return "maintain";
  }
  return "maintain";
}

/** Advance a stored phase when weight reaches the current target. A later rebound does not restart the cut. */
export function advancePhase(profile: PhasePlan, weight: number): GoalPhase {
  if (profile.phase === "cut" && profile.cutWeight != null && weight <= profile.cutWeight + 0.4) {
    if (profile.goal === "cut_then_build" && profile.bulkWeight != null && weight < profile.bulkWeight - 0.4) return "gain";
    return "maintain";
  }
  if (profile.phase === "gain" && profile.bulkWeight != null && weight >= profile.bulkWeight - 0.4) return "maintain";
  return profile.phase;
}

export function phaseTargetWeight(profile: Pick<PhasePlan, "cutWeight" | "bulkWeight">, phase: GoalPhase): number | null {
  if (phase === "cut") return profile.cutWeight;
  if (phase === "gain") return profile.bulkWeight;
  return null;
}

const DEFICIT: Record<Exclude<FoodGoal, "health" | "muscle">, Record<GoalIntensity, number>> = {
  weight_loss: { easy: 250, steady: 500, faster: 750 },
  fat_loss: { easy: 200, steady: 350, faster: 500 },
  cut_then_build: { easy: 250, steady: 500, faster: 750 },
};

const SURPLUS: Record<GoalIntensity, number> = {
  easy: 150,
  steady: 250,
  faster: 400,
};

/** Starting target from expenditure, goal, and pace. */
export function phaseCalorieTarget(
  tdee: number,
  phase: GoalPhase,
  goal: FoodGoal,
  intensity: GoalIntensity,
  bmr: number | null,
): number {
  const floor = Math.max(1200, bmr ?? 1400);
  if (phase === "maintain" || goal === "health") return Math.max(floor, Math.round(tdee));
  if (phase === "gain") return Math.round(tdee + SURPLUS[intensity]);
  const deficit = goal === "fat_loss" ? DEFICIT.fat_loss[intensity] : DEFICIT.weight_loss[intensity];
  return Math.max(floor, Math.round(tdee - deficit));
}

export function inferredProteinG(weight: number, unit: "lb" | "kg", goal: FoodGoal, phase: GoalPhase): number {
  const lb = unit === "kg" ? weight / 0.45359237 : weight;
  const perLb = goal === "health" ? 0.7 : goal === "fat_loss" || phase === "cut" ? 1 : 0.85;
  return Math.round(lb * perLb);
}

export function inferredFatG(weight: number, unit: "lb" | "kg"): number {
  const lb = unit === "kg" ? weight / 0.45359237 : weight;
  return Math.max(30, Math.round(lb * 0.3));
}

export function carbTargetG(calories: number, proteinG: number, fatG: number): number {
  return Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));
}

export function weeklyWeightChange(points: { date: string; weight: number }[]): number | null {
  if (points.length < 2) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const days = (Date.parse(`${last.date}T12:00:00Z`) - Date.parse(`${first.date}T12:00:00Z`)) / 86400000;
  if (!(days >= 6)) return null;
  return ((last.weight - first.weight) / days) * 7;
}

/** Expected weekly weight change from the gap between target intake and expenditure. */
export function weeklyChangeFromCalories(targetCalories: number, tdee: number, unit: "lb" | "kg"): number {
  const kcalPerUnit = unit === "kg" ? 7700 : 3500;
  return ((targetCalories - tdee) * 7) / kcalPerUnit;
}

export function predictGoalDate(input: {
  today: string;
  currentWeight: number;
  targetWeight: number | null;
  weeklyChange: number | null;
  phase: GoalPhase;
  paceSource?: "weigh_ins" | "calories";
}): { date: string | null; weeks: number | null; note: string } {
  if (input.targetWeight == null) {
    return {
      date: null,
      weeks: null,
      note:
        input.phase === "maintain"
          ? "This goal is holding weight, so there is no later date to estimate."
          : "Add a goal weight if you want a date for this goal.",
    };
  }
  const remaining = input.targetWeight - input.currentWeight;
  if (Math.abs(remaining) < 0.5) {
    return { date: input.today, weeks: 0, note: "Current weight is already at this goal." };
  }
  if (input.weeklyChange == null) {
    return { date: null, weeks: null, note: "A goal date needs a calorie target, or two weigh-ins about a week apart." };
  }
  const movingToward =
    (remaining < 0 && input.weeklyChange < -0.05) || (remaining > 0 && input.weeklyChange > 0.05);
  if (!movingToward) {
    return {
      date: null,
      weeks: null,
      note:
        input.paceSource === "weigh_ins"
          ? "Recent weigh-ins are not moving toward this goal yet."
          : "The current calorie target is not moving weight toward this goal yet.",
    };
  }
  const weeks = Math.abs(remaining) / Math.abs(input.weeklyChange);
  const days = Math.max(1, Math.round(weeks * 7));
  return {
    date: addDaysIso(input.today, days),
    weeks: Math.round(weeks * 10) / 10,
    note:
      input.paceSource === "weigh_ins"
        ? "Estimated from the recent weight trend."
        : "Estimated from the current calorie target. Weigh-ins will replace this pace once they span about a week.",
  };
}

export function weightKg(weight: number, unit: "lb" | "kg"): number {
  return unit === "kg" ? weight : lbToKg(weight);
}
