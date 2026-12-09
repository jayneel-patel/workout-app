import type pg from "pg";
import { seedBeginnerTemplates, type SeedBeginnerResult } from "../templates/seedBeginner";
import { estimateStartingLoads } from "./estimateStarts";
import type { OnboardingAnswers, OnboardingProfileStored } from "./types";

export function validateOnboardingAnswers(raw: unknown): OnboardingAnswers {
  const a = raw as Partial<OnboardingAnswers>;
  if (!a || typeof a !== "object") throw new Error("Invalid payload");
  if (!a.experience) throw new Error("experience is required");
  if (!a.sex) throw new Error("sex is required");
  if (a.bodyWeight == null || !(Number(a.bodyWeight) > 0)) throw new Error("body weight is required");
  if (a.bodyWeightUnit !== "lb" && a.bodyWeightUnit !== "kg") throw new Error("bodyWeightUnit must be lb or kg");
  if (!Array.isArray(a.equipment) || a.equipment.length === 0) throw new Error("Pick at least one equipment option");
  if (!a.goal) throw new Error("goal is required");
  const days = Number(a.daysPerWeek ?? 3);
  if (!(days >= 1 && days <= 7)) throw new Error("daysPerWeek must be 1–7");

  return {
    displayName: a.displayName?.trim() || undefined,
    experience: a.experience,
    sex: a.sex,
    bodyWeight: Number(a.bodyWeight),
    bodyWeightUnit: a.bodyWeightUnit,
    heightCm: a.heightCm != null && Number(a.heightCm) > 0 ? Number(a.heightCm) : null,
    ageYears: a.ageYears != null && Number(a.ageYears) > 0 ? Number(a.ageYears) : null,
    equipment: a.equipment,
    goal: a.goal,
    daysPerWeek: days,
    sessionTitleStyle: a.sessionTitleStyle === "muscle_list" ? "muscle_list" : "ppl",
  };
}

export async function saveOnboarding(
  client: pg.PoolClient,
  userId: string,
  answers: OnboardingAnswers,
): Promise<OnboardingProfileStored & { templates: SeedBeginnerResult }> {
  const startingLoads = estimateStartingLoads(answers);
  const completedAt = new Date().toISOString();

  const bodyKg =
    answers.bodyWeightUnit === "kg" ? answers.bodyWeight : answers.bodyWeight / 2.20462262;

  await client.query(
    `UPDATE users
     SET display_name = coalesce($2, display_name),
         height_cm = coalesce($3, height_cm),
         body_mass_kg = $4,
         preferred_weight_unit = $5::weight_unit_pref,
         onboarding_completed_at = now(),
         preferences = preferences
           || jsonb_build_object(
                'sessionTitleStyle', $6::text,
                'onboarding', $7::jsonb,
                'startingLoads', $8::jsonb
              ),
         updated_at = now()
     WHERE id = $1::uuid`,
    [
      userId,
      answers.displayName ?? null,
      answers.heightCm ?? null,
      Math.round(bodyKg * 10) / 10,
      answers.bodyWeightUnit,
      answers.sessionTitleStyle,
      JSON.stringify(answers),
      JSON.stringify(startingLoads),
    ],
  );

  const templates = await seedBeginnerTemplates(client, userId, answers);

  return { answers, startingLoads, completedAt, templates };
}

export async function getOnboardingState(
  client: pg.PoolClient,
  userId: string,
): Promise<{
  completed: boolean;
  preferences: Record<string, unknown>;
  bodyMassKg: number | null;
  heightCm: number | null;
  displayName: string | null;
}> {
  const { rows } = await client.query<{
    onboarding_completed_at: string | null;
    preferences: Record<string, unknown>;
    body_mass_kg: string | null;
    height_cm: string | null;
    display_name: string | null;
  }>(
    `SELECT onboarding_completed_at::text, preferences, body_mass_kg::text, height_cm::text, display_name
     FROM users WHERE id = $1::uuid`,
    [userId],
  );
  const row = rows[0];
  if (!row) throw new Error("User not found");
  return {
    completed: row.onboarding_completed_at != null,
    preferences: row.preferences ?? {},
    bodyMassKg: row.body_mass_kg != null ? Number(row.body_mass_kg) : null,
    heightCm: row.height_cm != null ? Number(row.height_cm) : null,
    displayName: row.display_name,
  };
}
