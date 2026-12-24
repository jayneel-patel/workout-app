import {
  phaseCalorieTarget,
  startingPhase,
  weeklyChangeFromCalories,
  weightKg,
  type FoodGoal,
  type GoalIntensity,
  type GoalPhase,
} from "./plan";
import {
  activityFromWeeklyDays,
  estimateBmr,
  estimateTdeeFromWeeklyDays,
  type ActivityLevel,
} from "./tdee";

export interface OutlookInput {
  sex: "male" | "female" | "unspecified";
  ageYears: number;
  heightCm: number;
  weight: number;
  weightUnit: "lb" | "kg";
  goal: FoodGoal;
  intensity?: GoalIntensity;
  daysPerWeek: number;
  cutWeight?: number | null;
  bulkWeight?: number | null;
  horizonDays?: number;
  /** When logged days have already refined expenditure, scale the formula to that number. */
  learnedTdee?: number | null;
}

export interface GoalOutlook {
  activity: ActivityLevel;
  phase: GoalPhase;
  bmr: number;
  tdee: number;
  calorieTarget: number;
  weeklyChange: number;
  horizonDays: number;
  futureWeight: number;
  futureTdee: number;
  futureCalorieTarget: number;
  weightChange: number;
}

function formulaTdee(input: OutlookInput, weight: number): { bmr: number; tdee: number } | null {
  const bmr = estimateBmr({
    sex: input.sex,
    ageYears: input.ageYears,
    heightCm: input.heightCm,
    weightKg: weightKg(weight, input.weightUnit),
  });
  const tdee = estimateTdeeFromWeeklyDays(bmr, input.daysPerWeek);
  if (bmr == null || tdee == null) return null;
  return { bmr, tdee };
}

function roundWeight(weight: number): number {
  return Math.round(weight * 10) / 10;
}

/** Starting calories from body stats, training days, and goal, then the same plan after the horizon. */
export function projectGoalOutlook(input: OutlookInput): GoalOutlook | null {
  if (!(input.ageYears > 0) || !(input.heightCm > 0) || !(input.weight > 0)) return null;
  const activity = activityFromWeeklyDays(input.daysPerWeek);
  const start = formulaTdee(input, input.weight);
  if (!start) return null;

  const scale =
    input.learnedTdee != null && start.tdee > 0 ? input.learnedTdee / start.tdee : 1;
  const intensity = input.intensity ?? "steady";
  const phase = startingPhase(
    {
      goal: input.goal,
      cutWeight: input.cutWeight ?? null,
      bulkWeight: input.bulkWeight ?? null,
    },
    input.weight,
  );
  const horizonDays = input.horizonDays ?? 90;
  const startTdee = Math.round(start.tdee * scale);
  const startTarget = phaseCalorieTarget(startTdee, phase, input.goal, intensity, start.bmr);

  let weight = input.weight;
  let currentPhase = phase;
  let futureBmr = start.bmr;
  let futureTdee = startTdee;
  let futureTarget = startTarget;

  for (let day = 0; day < horizonDays; day += 1) {
    const atWeight = formulaTdee(input, weight);
    if (!atWeight) break;
    futureBmr = atWeight.bmr;
    futureTdee = Math.round(atWeight.tdee * scale);
    futureTarget = phaseCalorieTarget(futureTdee, currentPhase, input.goal, intensity, futureBmr);
    const dailyChange = weeklyChangeFromCalories(futureTarget, futureTdee, input.weightUnit) / 7;
    weight = Math.max(input.weightUnit === "kg" ? 35 : 77, weight + dailyChange);

    if (currentPhase === "cut" && input.cutWeight != null && weight <= input.cutWeight) {
      weight = input.cutWeight;
      currentPhase = input.goal === "cut_then_build" ? "gain" : "maintain";
    } else if (currentPhase === "gain" && input.bulkWeight != null && weight >= input.bulkWeight) {
      weight = input.bulkWeight;
      currentPhase = "maintain";
    }
  }

  const end = formulaTdee(input, weight);
  if (end) {
    futureBmr = end.bmr;
    futureTdee = Math.round(end.tdee * scale);
    futureTarget = phaseCalorieTarget(futureTdee, currentPhase, input.goal, intensity, futureBmr);
  }

  return {
    activity,
    phase,
    bmr: start.bmr,
    tdee: startTdee,
    calorieTarget: startTarget,
    weeklyChange: Math.round(weeklyChangeFromCalories(startTarget, startTdee, input.weightUnit) * 10) / 10,
    horizonDays,
    futureWeight: roundWeight(weight),
    futureTdee,
    futureCalorieTarget: futureTarget,
    weightChange: roundWeight(weight - input.weight),
  };
}

export function foodGoalFromTraining(goal: string): FoodGoal {
  if (goal === "weight_loss" || goal === "fat_loss" || goal === "muscle" || goal === "health" || goal === "cut_then_build") {
    return goal;
  }
  if (goal === "hypertrophy" || goal === "strength") return "muscle";
  if (goal === "general") return "health";
  return "health";
}

export function trainingRepGoal(goal: string): "strength" | "hypertrophy" | "general" | "fat_loss" {
  const food = foodGoalFromTraining(goal);
  if (food === "weight_loss" || food === "fat_loss" || food === "cut_then_build") return "fat_loss";
  if (food === "muscle") return "hypertrophy";
  return "general";
}
