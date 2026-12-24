import type pg from "pg";
import type { OnboardingAnswers } from "../onboarding/types";
import {
  advancePhase,
  goalNeedsBulkWeight,
  goalNeedsCutWeight,
  goalNeedsIntensity,
  startingPhase,
  type FoodGoal,
  type GoalIntensity,
  type GoalPhase,
} from "./plan";
import { foodGoalFromTraining } from "./outlook";

export type { FoodGoal, GoalIntensity };

export interface NutritionOverrides {
  calorieTarget: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbG: number | null;
}

export interface NutritionProfile {
  sex: "male" | "female" | "unspecified";
  ageYears: number;
  heightCm: number;
  weight: number;
  weightUnit: "lb" | "kg";
  goal: FoodGoal;
  intensity: GoalIntensity;
  cutWeight: number | null;
  bulkWeight: number | null;
  phase: GoalPhase;
  overrides: NutritionOverrides;
  completedAt: string;
}

const GOALS: FoodGoal[] = ["weight_loss", "fat_loss", "muscle", "health", "cut_then_build"];
const INTENSITIES: GoalIntensity[] = ["easy", "steady", "faster"];

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function positiveOrNull(value: unknown, label: string): number | null {
  const n = num(value);
  if (n == null) return null;
  if (!(n > 0)) throw new Error(`${label} needs to be above zero`);
  return Math.round(n);
}

export function emptyOverrides(): NutritionOverrides {
  return { calorieTarget: null, proteinG: null, fatG: null, carbG: null };
}

export function parseOverrides(raw: unknown): NutritionOverrides {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    calorieTarget: positiveOrNull(body.calorieTarget, "Calorie target"),
    proteinG: positiveOrNull(body.proteinG, "Protein"),
    fatG: positiveOrNull(body.fatG, "Fat"),
    carbG: positiveOrNull(body.carbG, "Carbs"),
  };
}

export function parseNutritionProfile(raw: unknown): NutritionProfile {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sex =
    body.sex === "female" || body.sex === "male" || body.sex === "unspecified" ? body.sex : null;
  const ageYears = num(body.ageYears);
  const heightCm = num(body.heightCm);
  const weight = num(body.weight);
  const weightUnit = body.weightUnit === "kg" ? "kg" : "lb";
  const goal = GOALS.includes(body.goal as FoodGoal) ? (body.goal as FoodGoal) : null;
  if (!sex || ageYears == null || heightCm == null || weight == null) {
    throw new Error("Add sex, age, height, and weight");
  }
  if (!(ageYears >= 14 && ageYears <= 90)) throw new Error("Enter an age between 14 and 90");
  if (!(heightCm >= 120 && heightCm <= 230)) throw new Error("Enter a height between 4 ft and 7 ft 6 in");
  if (!(weight > 0)) throw new Error("Enter a current weight");
  if (!goal) throw new Error("Choose a goal");

  const intensity = INTENSITIES.includes(body.intensity as GoalIntensity)
    ? (body.intensity as GoalIntensity)
    : goalNeedsIntensity(goal)
      ? null
      : "steady";
  if (!intensity) throw new Error("Choose how quickly you want to go");

  const cutWeight = num(body.cutWeight);
  const bulkWeight = num(body.bulkWeight);
  if (goal === "cut_then_build" && (cutWeight == null || !(cutWeight > 0) || bulkWeight == null || !(bulkWeight > 0))) {
    throw new Error("Enter the cut-to weight and the build-to weight");
  }
  if (goal === "cut_then_build" && cutWeight != null && bulkWeight != null && bulkWeight <= cutWeight) {
    throw new Error("The build-to weight needs to be above the cut-to weight");
  }

  const savedPhase = body.phase === "cut" || body.phase === "maintain" || body.phase === "gain" ? body.phase : null;
  const draft = {
    goal,
    cutWeight: goalNeedsCutWeight(goal) ? cutWeight : null,
    bulkWeight: goalNeedsBulkWeight(goal) ? bulkWeight : null,
  };

  return {
    sex,
    ageYears: Math.round(ageYears),
    heightCm: Math.round(heightCm * 10) / 10,
    weight,
    weightUnit,
    goal,
    intensity,
    cutWeight: draft.cutWeight,
    bulkWeight: draft.bulkWeight,
    phase: savedPhase ?? startingPhase(draft, weight),
    overrides: parseOverrides(body.overrides),
    completedAt: typeof body.completedAt === "string" ? body.completedAt : new Date().toISOString(),
  };
}

export function readNutritionProfile(preferences: unknown): NutritionProfile | null {
  const root = preferences && typeof preferences === "object" ? (preferences as Record<string, unknown>) : {};
  if (!root.nutritionProfile) return null;
  try {
    return parseNutritionProfile(root.nutritionProfile);
  } catch {
    return null;
  }
}

async function writeNutritionProfile(client: pg.PoolClient, userId: string, profile: NutritionProfile): Promise<void> {
  await client.query(
    `UPDATE users
     SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{nutritionProfile}', $2::jsonb, true),
         updated_at = now()
     WHERE id = $1::uuid`,
    [userId, JSON.stringify(profile)],
  );
}

export function nutritionDraftFromOnboarding(
  answers: Pick<
    OnboardingAnswers,
    "sex" | "ageYears" | "heightCm" | "bodyWeight" | "bodyWeightUnit" | "goal" | "intensity" | "cutWeight" | "bulkWeight"
  >,
  current?: NutritionProfile | null,
): Record<string, unknown> | null {
  if (answers.ageYears == null || answers.heightCm == null) return null;
  const goal = foodGoalFromTraining(answers.goal);
  return {
    sex: answers.sex,
    ageYears: answers.ageYears,
    heightCm: answers.heightCm,
    weight: answers.bodyWeight,
    weightUnit: answers.bodyWeightUnit,
    goal,
    intensity: answers.intensity ?? current?.intensity ?? "steady",
    cutWeight: goalNeedsCutWeight(goal) ? (answers.cutWeight ?? current?.cutWeight ?? null) : null,
    bulkWeight: goalNeedsBulkWeight(goal) ? (answers.bulkWeight ?? current?.bulkWeight ?? null) : null,
    overrides: current?.overrides ?? emptyOverrides(),
  };
}

export async function saveNutritionFromOnboarding(
  client: pg.PoolClient,
  userId: string,
  answers: OnboardingAnswers,
): Promise<NutritionProfile | null> {
  const current = await loadNutritionProfile(client, userId);
  const draft = nutritionDraftFromOnboarding(answers, current);
  if (!draft) return current;
  return saveNutritionProfile(client, userId, draft);
}

export async function ensureNutritionFromOnboarding(
  client: pg.PoolClient,
  userId: string,
  preferences: unknown,
): Promise<NutritionProfile | null> {
  const current = readNutritionProfile(preferences);
  if (current) return current;
  const root = preferences && typeof preferences === "object" ? (preferences as Record<string, unknown>) : {};
  const onboarding = root.onboarding as OnboardingAnswers | undefined;
  if (!onboarding) return null;
  const draft = nutritionDraftFromOnboarding(onboarding, null);
  if (!draft) return null;
  try {
    return await saveNutritionProfile(client, userId, draft);
  } catch {
    return null;
  }
}

export async function saveNutritionProfile(
  client: pg.PoolClient,
  userId: string,
  raw: unknown,
): Promise<NutritionProfile> {
  const current = await loadNutritionProfile(client, userId);
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const profile = parseNutritionProfile({
    ...body,
    overrides: body.overrides ?? current?.overrides ?? emptyOverrides(),
  });
  const goalChanged = !current || current.goal !== profile.goal || current.intensity !== profile.intensity;
  const fresh = {
    ...profile,
    phase: startingPhase(profile, profile.weight),
    overrides: goalChanged && body.overrides == null ? emptyOverrides() : profile.overrides,
    completedAt: new Date().toISOString(),
  };
  await writeNutritionProfile(client, userId, fresh);
  return fresh;
}

export async function saveNutritionOverrides(
  client: pg.PoolClient,
  userId: string,
  raw: unknown,
): Promise<NutritionProfile> {
  const current = await loadNutritionProfile(client, userId);
  if (!current) throw new Error("Set up food first");
  const next = { ...current, overrides: parseOverrides(raw) };
  await writeNutritionProfile(client, userId, next);
  return next;
}

export async function clearNutritionProfile(client: pg.PoolClient, userId: string): Promise<void> {
  await client.query(
    `UPDATE users
     SET preferences = coalesce(preferences, '{}'::jsonb) - 'nutritionProfile',
         updated_at = now()
     WHERE id = $1::uuid`,
    [userId],
  );
}

async function loadNutritionProfile(client: pg.PoolClient, userId: string): Promise<NutritionProfile | null> {
  const { rows } = await client.query<{ preferences: unknown }>(
    `SELECT preferences FROM users WHERE id = $1::uuid`,
    [userId],
  );
  return readNutritionProfile(rows[0]?.preferences);
}

/** Move the stored phase forward when the latest weight reaches the current target. */
export async function syncNutritionPhase(
  client: pg.PoolClient,
  userId: string,
  profile: NutritionProfile,
  weight: number,
): Promise<NutritionProfile> {
  const phase = advancePhase(profile, weight);
  if (phase === profile.phase) return profile;
  const next = { ...profile, phase };
  await writeNutritionProfile(client, userId, next);
  return next;
}

export function heightCmFromFeet(feet: number, inches: number): number {
  return Math.round((feet * 12 + inches) * 2.54 * 10) / 10;
}

export function feetInchesFromCm(cm: number): { feet: number; inches: number } {
  const total = cm / 2.54;
  let feet = Math.floor(total / 12);
  let inches = Math.round(total - feet * 12);
  if (inches === 12) {
    feet += 1;
    inches = 0;
  }
  return { feet, inches };
}
