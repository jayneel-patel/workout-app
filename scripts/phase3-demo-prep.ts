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

const answers: OnboardingAnswers = {
  displayName: "You",
  experience: "intermediate",
  sex: "male",
  bodyWeight: 180,
  bodyWeightUnit: "lb",
  heightCm: 178,
  ageYears: 24,
  equipment: ["barbell", "dumbbell", "cable", "machines", "smith"],
  goal: "muscle",
  intensity: "steady",
  bulkWeight: 185,
  daysPerWeek: 5,
  sessionTitleStyle: "muscle_list",
};

const result = await withClient(async (client) => {
  const onboard = await saveOnboarding(client, LOCAL_SEED_USER_ID, answers);
  const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
  const suggestion = await suggestTodayTemplate(client, LOCAL_SEED_USER_ID);
  const templateId = suggestion?.templateId ?? templates[0]?.id;
  if (!templateId) throw new Error("No templates — run npm run templates:seed first");

  // Plan for *today* using weekday-aware suggestion when we have a matching template.
  const asOf = todayIso();
  const planTemplateId = suggestion?.templateId ?? templateId;
  const { rows: existingPlan } = await client.query<{ id: string }>(
    `SELECT id::text FROM workouts
     WHERE user_id = $1::uuid AND performed_on = $2::date AND status = 'planned'
     LIMIT 1`,
    [LOCAL_SEED_USER_ID, asOf],
  );

  let planned = existingPlan[0]
    ? { workoutId: existingPlan[0].id, sessionPath: `/session/${existingPlan[0].id}`, reused: true }
    : null;

  if (!planned && planTemplateId) {
    const session = await startSessionFromTemplate(client, LOCAL_SEED_USER_ID, {
      templateId: planTemplateId,
      performedOn: asOf,
      status: "planned",
    });
    planned = { workoutId: session.workoutId, sessionPath: session.sessionPath, reused: false };
  }

  // Clear stale demo plans on other days so Train doesn't show the wrong weekday.
  await client.query(
    `UPDATE workouts
     SET status = 'skipped'
     WHERE user_id = $1::uuid
       AND status = 'planned'
       AND performed_on <> $2::date`,
    [LOCAL_SEED_USER_ID, asOf],
  );

  return {
    startingLoads: onboard.startingLoads.length,
    templatesSeeded: onboard.templates,
    templateCount: templates.length,
    suggestion: suggestion?.templateName ?? null,
    planned,
    asOf,
    plannedFor: suggestion?.templateName ?? null,
    urls: {
      demo: "http://localhost:3000/demo",
      session: "http://localhost:3000/session",
      setup: `http://localhost:3000/session/setup?templateId=${templateId}`,
      planned: planned ? `http://localhost:3000${planned.sessionPath}` : null,
      onboarding: "http://localhost:3000/onboarding",
      templates: "http://localhost:3000/templates",
    },
  };
});

console.log(JSON.stringify(result, null, 2));
