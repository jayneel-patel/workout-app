import type pg from "pg";
import {
  calorieTarget,
  estimateBmr,
  estimateTdee,
  estimateTdeeFromLog,
  lbToKg,
  type ActivityLevel,
  type CalorieGoal,
  type Sex,
} from "./tdee";
import { listDailyMetrics } from "./metrics";
import { addDaysIso } from "../workouts/paths";

export interface NutritionSettings {
  activity: ActivityLevel;
  goal: CalorieGoal;
}

export interface NutritionEstimate {
  weightUnit: "lb" | "kg";
  bmr: number | null;
  formulaTdee: number | null;
  loggedTdee: number | null;
  target: number | null;
  settings: NutritionSettings;
  missing: string[];
}

const ACTIVITIES: ActivityLevel[] = ["sedentary", "light", "moderate", "active", "very_active"];
const GOALS: CalorieGoal[] = ["cut", "maintain", "gain"];

export function readNutritionSettings(preferences: unknown): NutritionSettings {
  const root = preferences && typeof preferences === "object" ? (preferences as Record<string, unknown>) : {};
  const nutrition =
    root.nutrition && typeof root.nutrition === "object" ? (root.nutrition as Record<string, unknown>) : {};
  const activity = ACTIVITIES.includes(nutrition.activity as ActivityLevel)
    ? (nutrition.activity as ActivityLevel)
    : "moderate";
  const goal = GOALS.includes(nutrition.goal as CalorieGoal) ? (nutrition.goal as CalorieGoal) : "maintain";
  return { activity, goal };
}

export async function saveNutritionSettings(
  client: pg.PoolClient,
  userId: string,
  settings: NutritionSettings,
): Promise<void> {
  if (!ACTIVITIES.includes(settings.activity) || !GOALS.includes(settings.goal)) {
    throw new Error("Choose activity and goal");
  }
  await client.query(
    `UPDATE users
     SET preferences = jsonb_set(coalesce(preferences, '{}'::jsonb), '{nutrition}', $2::jsonb, true),
         updated_at = now()
     WHERE id = $1::uuid`,
    [userId, JSON.stringify(settings)],
  );
}

export async function nutritionEstimate(
  client: pg.PoolClient,
  userId: string,
  today: string,
): Promise<NutritionEstimate> {
  const { rows } = await client.query<{
    birth_date: string | null;
    height_cm: string | null;
    preferred_weight_unit: "lb" | "kg";
    preferences: unknown;
  }>(
    `SELECT birth_date::text, height_cm::text, preferred_weight_unit::text, preferences
     FROM users WHERE id = $1::uuid`,
    [userId],
  );
  const user = rows[0];
  if (!user) throw new Error("Profile not found");

  const prefs = user.preferences && typeof user.preferences === "object" ? (user.preferences as Record<string, unknown>) : {};
  const onboarding =
    prefs.onboarding && typeof prefs.onboarding === "object" ? (prefs.onboarding as Record<string, unknown>) : {};
  const sex = onboarding.sex === "male" || onboarding.sex === "female" ? (onboarding.sex as Sex) : null;
  const ageFromBirth = user.birth_date ? ageOn(user.birth_date, today) : null;
  const ageYears =
    ageFromBirth ?? (typeof onboarding.ageYears === "number" ? onboarding.ageYears : null);
  const heightCm = user.height_cm != null ? Number(user.height_cm) : typeof onboarding.heightCm === "number" ? onboarding.heightCm : null;
  const settings = readNutritionSettings(user.preferences);

  const recent = await listDailyMetrics(client, userId, addDaysIso(today, -27), today);
  const latestWeight = [...recent].reverse().find((day) => day.morningWeight != null)?.morningWeight ?? null;
  const fallbackWeight =
    latestWeight ??
    (typeof onboarding.bodyWeight === "number"
      ? user.preferred_weight_unit === "kg" && onboarding.bodyWeightUnit === "lb"
        ? lbToKg(onboarding.bodyWeight)
        : onboarding.bodyWeightUnit === "kg" && user.preferred_weight_unit === "lb"
          ? onboarding.bodyWeight / 0.45359237
          : onboarding.bodyWeight
      : null);
  const weightKg =
    fallbackWeight == null ? null : user.preferred_weight_unit === "kg" ? fallbackWeight : lbToKg(fallbackWeight);

  const missing: string[] = [];
  if (!sex) missing.push("sex");
  if (ageYears == null) missing.push("age");
  if (heightCm == null) missing.push("height");
  if (weightKg == null) missing.push("weight");

  const bmr = estimateBmr({ sex, ageYears, heightCm, weightKg });
  const formulaTdee = estimateTdee(bmr, settings.activity);
  const loggedTdee = estimateTdeeFromLog(
    recent.map((day) => ({
      calories: day.calories,
      weightKg:
        day.morningWeight == null
          ? null
          : user.preferred_weight_unit === "kg"
            ? day.morningWeight
            : lbToKg(day.morningWeight),
    })),
  );
  const used = loggedTdee ?? formulaTdee;
  return {
    weightUnit: user.preferred_weight_unit,
    bmr,
    formulaTdee,
    loggedTdee,
    target: calorieTarget(used, settings.goal),
    settings,
    missing,
  };
}

function ageOn(birthDate: string, today: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty! - by!;
  if (tm! < bm! || (tm === bm && td! < bd!)) age -= 1;
  return age;
}
