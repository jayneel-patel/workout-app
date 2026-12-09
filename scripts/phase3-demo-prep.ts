/**
 * Prep seed user for Phase 3 observation (idempotent).
 *   npm run demo:prep
 *
 * - Ensures onboarding estimates exist (does not wipe templates)
 * - Schedules a planned session for tomorrow from the suggested / first template
 */
import { withClient } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { saveOnboarding } from "../src/lib/onboarding/save";
import type { OnboardingAnswers } from "../src/lib/onboarding/types";
import { startSessionFromTemplate } from "../src/lib/sessions/startSession";
import { suggestTodayTemplate } from "../src/lib/sessions/suggestToday";
import { listTemplates } from "../src/lib/templates/templates";
import { todayIso } from "../src/lib/workouts/paths";

loadProjectEnv();

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

const answers: OnboardingAnswers = {
  displayName: "You",
  experience: "intermediate",
  sex: "male",
  bodyWeight: 180,
  bodyWeightUnit: "lb",
  heightCm: 178,
  ageYears: 24,
  equipment: ["barbell", "dumbbell", "cable", "machines", "smith"],
  goal: "hypertrophy",
  daysPerWeek: 5,
  sessionTitleStyle: "muscle_list",
};

const result = await withClient(async (client) => {
  const onboard = await saveOnboarding(client, LOCAL_SEED_USER_ID, answers);
  const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
  const suggestion = await suggestTodayTemplate(client, LOCAL_SEED_USER_ID);
  const templateId = suggestion?.templateId ?? templates[0]?.id;
  if (!templateId) throw new Error("No templates — run npm run templates:seed first");

  const tomorrow = addDays(todayIso(), 1);
  const { rows: existingPlan } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid AND performed_on = $2::date AND status = 'planned'
     LIMIT 1`,
    [LOCAL_SEED_USER_ID, tomorrow],
  );

  let planned = existingPlan[0]
    ? { workoutId: existingPlan[0].id, sessionPath: `/session/${existingPlan[0].id}`, reused: true }
    : null;

  if (!planned) {
    const session = await startSessionFromTemplate(client, LOCAL_SEED_USER_ID, {
      templateId,
      performedOn: tomorrow,
      status: "planned",
    });
    planned = { workoutId: session.workoutId, sessionPath: session.sessionPath, reused: false };
  }

  return {
    startingLoads: onboard.startingLoads.length,
    templatesSeeded: onboard.templates,
    templateCount: templates.length,
    suggestion: suggestion?.templateName ?? null,
    planned,
    tomorrow,
    urls: {
      demo: "http://localhost:3000/demo",
      session: "http://localhost:3000/session",
      setup: `http://localhost:3000/session/setup?templateId=${templateId}`,
      planned: `http://localhost:3000${planned.sessionPath}`,
      onboarding: "http://localhost:3000/onboarding",
      templates: "http://localhost:3000/templates",
    },
  };
});

console.log(JSON.stringify(result, null, 2));
