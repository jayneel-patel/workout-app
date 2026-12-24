import type pg from "pg";
import {
  carbTargetG,
  inferredFatG,
  inferredProteinG,
  phaseCalorieTarget,
  phaseTargetWeight,
  predictGoalDate,
  weeklyChangeFromCalories,
  weeklyWeightChange,
  weightKg,
  type GoalPhase,
} from "./plan";
import { projectGoalOutlook, type GoalOutlook } from "./outlook";
import {
  ensureNutritionFromOnboarding,
  readNutritionProfile,
  syncNutritionPhase,
  type NutritionProfile,
} from "./setup";
import {
  activityFromWeeklyDays,
  estimateBmr,
  estimateTdeeFromWeeklyDays,
  estimateTdeeFromLog,
  type ActivityLevel,
} from "./tdee";
import { listDailyMetrics } from "./metrics";
import { addDaysIso } from "../workouts/paths";

export interface NutritionEstimate {
  ready: boolean;
  profile: NutritionProfile | null;
  weightUnit: "lb" | "kg";
  weightUsed: number | null;
  weightSource: "logged" | "setup" | null;
  lastWeighIn: string | null;
  bmr: number | null;
  formulaTdee: number | null;
  loggedTdee: number | null;
  learnedTdee: number | null;
  target: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbG: number | null;
  automatic: { target: number | null; proteinG: number | null; fatG: number | null; carbG: number | null };
  phase: GoalPhase | null;
  phaseWeight: number | null;
  prediction: { date: string | null; weeks: number | null; note: string } | null;
  weeklyChange: number | null;
  trainingDays: number;
  weeklyDays: number;
  trainedToday: boolean;
  activityUsed: ActivityLevel | null;
  pairedDays: number;
  missing: string[];
  outlook: GoalOutlook | null;
}

export async function nutritionEstimate(
  client: pg.PoolClient,
  userId: string,
  today: string,
): Promise<NutritionEstimate> {
  const { rows } = await client.query<{
    preferred_weight_unit: "lb" | "kg";
    preferences: unknown;
  }>(`SELECT preferred_weight_unit::text, preferences FROM users WHERE id = $1::uuid`, [userId]);
  const user = rows[0];
  if (!user) throw new Error("Profile not found");

  const profile =
    readNutritionProfile(user.preferences) ??
    (await ensureNutritionFromOnboarding(client, userId, user.preferences));
  const empty: NutritionEstimate = {
    ready: false,
    profile,
    weightUnit: profile?.weightUnit ?? user.preferred_weight_unit,
    weightUsed: null,
    weightSource: null,
    lastWeighIn: null,
    bmr: null,
    formulaTdee: null,
    loggedTdee: null,
    learnedTdee: null,
    target: null,
    proteinG: null,
    fatG: null,
    carbG: null,
    automatic: { target: null, proteinG: null, fatG: null, carbG: null },
    phase: null,
    phaseWeight: null,
    prediction: null,
    weeklyChange: null,
    trainingDays: 0,
    weeklyDays: 0,
    trainedToday: false,
    activityUsed: null,
    pairedDays: 0,
    missing: ["nutrition setup"],
    outlook: null,
  };
  if (!profile) return empty;

  const recent = await listDailyMetrics(client, userId, addDaysIso(today, -27), today);
  const weighIns = recent
    .filter((day) => day.morningWeight != null)
    .map((day) => ({ date: day.metricDate, weight: day.morningWeight! }));
  const latest = weighIns[weighIns.length - 1] ?? null;
  const weightUsed = latest?.weight ?? profile.weight;
  const weightSource = latest ? "logged" : "setup";
  const activeProfile = await syncNutritionPhase(client, userId, profile, weightUsed);

  const { rows: trainingRows } = await client.query<{ days: string; today: string }>(
    `SELECT count(DISTINCT performed_on)::text AS days,
            count(*) FILTER (WHERE performed_on = $3::date)::text AS today
     FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on BETWEEN $2::date AND $3::date
       AND status NOT IN ('planned', 'skipped', 'in_progress')`,
    [userId, addDaysIso(today, -13), today],
  );
  const trainingDays = Number(trainingRows[0]?.days ?? 0);
  const trainedToday = Number(trainingRows[0]?.today ?? 0) > 0;
  const weeklyDays = trainingDays / 2;
  const plannedDays = onboardingDaysPerWeek(user.preferences);
  const daysForActivity = trainingDays === 0 ? (plannedDays ?? 3) : weeklyDays;
  const activityUsed = activityFromWeeklyDays(daysForActivity);

  const bmr = estimateBmr({
    sex: activeProfile.sex,
    ageYears: activeProfile.ageYears,
    heightCm: activeProfile.heightCm,
    weightKg: weightKg(weightUsed, activeProfile.weightUnit),
  });
  const formulaBase = estimateTdeeFromWeeklyDays(bmr, daysForActivity);
  const stepDays = recent.filter((day) => day.steps != null);
  const avgSteps =
    stepDays.length >= 5
      ? stepDays.reduce((sum, day) => sum + (day.steps ?? 0), 0) / stepDays.length
      : null;
  const formulaTdee = formulaBase == null ? null : tdeeWithSteps(formulaBase, avgSteps);
  const logDays = recent.map((day) => ({
    calories: day.calories,
    weightKg: day.morningWeight == null ? null : weightKg(day.morningWeight, activeProfile.weightUnit),
  }));
  const pairedDays = logDays.filter((day) => day.calories != null).length;
  const loggedTdee = estimateTdeeFromLog(logDays);
  const learnedTdee = blendTdee(formulaTdee, loggedTdee, pairedDays);
  const phase = activeProfile.phase;
  const inferredTarget =
    learnedTdee == null
      ? null
      : phaseCalorieTarget(learnedTdee, phase, activeProfile.goal, activeProfile.intensity, bmr);
  const inferredProtein = inferredProteinG(weightUsed, activeProfile.weightUnit, activeProfile.goal, phase);
  const inferredFat = inferredFatG(weightUsed, activeProfile.weightUnit);
  const target = activeProfile.overrides.calorieTarget ?? inferredTarget;
  const proteinG = activeProfile.overrides.proteinG ?? inferredProtein;
  const fatG = activeProfile.overrides.fatG ?? inferredFat;
  const carbG =
    activeProfile.overrides.carbG ?? (target == null ? null : carbTargetG(target, proteinG, fatG));
  const observedWeekly = weeklyWeightChange(weighIns);
  const plannedWeekly =
    observedWeekly == null && target != null && learnedTdee != null
      ? weeklyChangeFromCalories(target, learnedTdee, activeProfile.weightUnit)
      : null;
  const weeklyChange = observedWeekly ?? plannedWeekly;
  const phaseWeight = phaseTargetWeight(activeProfile, phase);

  return {
    ready: target != null,
    profile: activeProfile,
    weightUnit: activeProfile.weightUnit,
    weightUsed,
    weightSource,
    lastWeighIn: latest?.date ?? null,
    bmr,
    formulaTdee,
    loggedTdee,
    learnedTdee,
    target,
    proteinG,
    fatG,
    carbG,
    automatic: {
      target: inferredTarget,
      proteinG: inferredProtein,
      fatG: inferredFat,
      carbG: target == null ? null : carbTargetG(target, proteinG, fatG),
    },
    phase,
    phaseWeight,
    prediction: predictGoalDate({
      today,
      currentWeight: weightUsed,
      targetWeight: phaseWeight,
      weeklyChange,
      phase,
      paceSource: observedWeekly != null ? "weigh_ins" : "calories",
    }),
    weeklyChange,
    trainingDays,
    weeklyDays,
    trainedToday,
    activityUsed,
    pairedDays,
    missing: [],
    outlook: projectGoalOutlook({
      sex: activeProfile.sex,
      ageYears: activeProfile.ageYears,
      heightCm: activeProfile.heightCm,
      weight: weightUsed,
      weightUnit: activeProfile.weightUnit,
      goal: activeProfile.goal,
      intensity: activeProfile.intensity,
      daysPerWeek: daysForActivity,
      cutWeight: activeProfile.cutWeight,
      bulkWeight: activeProfile.bulkWeight,
      learnedTdee,
    }),
  };
}

function onboardingDaysPerWeek(preferences: unknown): number | null {
  const root = preferences && typeof preferences === "object" ? (preferences as Record<string, unknown>) : {};
  const onboarding = root.onboarding && typeof root.onboarding === "object"
    ? (root.onboarding as Record<string, unknown>)
    : null;
  const days = Number(onboarding?.daysPerWeek);
  return days >= 1 && days <= 7 ? days : null;
}

function blendTdee(formula: number | null, observed: number | null, pairedDays: number): number | null {
  if (observed == null) return formula;
  if (formula == null) return observed;
  const observedWeight = Math.min(0.85, Math.max(0.25, (pairedDays - 9) / 18));
  return Math.round(formula * (1 - observedWeight) + observed * observedWeight);
}

/** Nudge the formula when several recent days have steps. Logged intake replaces this later. */
function tdeeWithSteps(tdee: number, avgSteps: number | null): number {
  if (avgSteps == null) return tdee;
  const delta = Math.round((avgSteps - 7500) * 0.04);
  return tdee + Math.max(-200, Math.min(250, delta));
}
