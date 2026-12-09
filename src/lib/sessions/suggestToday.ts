import type pg from "pg";
import type { MuscleGroup } from "../catalog/muscleGroups";
import {
  classifyPplDay,
  formatSessionTitle,
  inferMusclesFromExercises,
  resolveSessionTitleStyle,
  type PplDay,
} from "./naming";
import { LOCAL_SEED_USER_ID } from "../db/seed";
import type { TemplateRow } from "../templates/templates";
import { listTemplates } from "../templates/templates";

export interface TodaySuggestion {
  templateId: string;
  templateName: string;
  reason: string;
  /** PPL bucket we think is due */
  dueDay: PplDay | null;
  recentTitles: string[];
}

/**
 * Pick a template for today: prefer the PPL day least recently trained among
 * the user's templates; fall back to least-used template name.
 */
export async function suggestTodayTemplate(
  client: pg.PoolClient,
  userId: string,
): Promise<TodaySuggestion | null> {
  const templates = await listTemplates(client, userId);
  if (!templates.length) return null;

  const { rows: prefRows } = await client.query<{ preferences: Record<string, unknown> }>(
    `SELECT preferences FROM users WHERE id = $1::uuid`,
    [userId],
  );
  const style = resolveSessionTitleStyle(prefRows[0]?.preferences, {
    isSeedUser: userId === LOCAL_SEED_USER_ID,
  });

  const { rows: recent } = await client.query<{
    title_raw: string | null;
    title_muscle_groups: MuscleGroup[] | null;
    performed_on: string;
    exercise_muscles: MuscleGroup[] | null;
  }>(
    `SELECT w.title_raw, w.title_muscle_groups, w.performed_on::text,
            array_agg(e.primary_muscle_group ORDER BY we.exercise_order)
              FILTER (WHERE e.primary_muscle_group IS NOT NULL) AS exercise_muscles
     FROM workouts w
     LEFT JOIN workout_exercises we ON we.workout_id = w.id
     LEFT JOIN exercises e ON e.id = we.exercise_id
     WHERE w.user_id = $1::uuid
       AND w.status NOT IN ('planned', 'skipped')
       AND w.performed_on >= (current_date - 21)
     GROUP BY w.id
     ORDER BY w.performed_on DESC
     LIMIT 12`,
    [userId],
  );

  const recentTitles = recent
    .map((r) => r.title_raw)
    .filter((t): t is string => !!t?.trim())
    .slice(0, 5);

  const lastDone = new Map<PplDay, string>();
  for (const r of recent) {
    const muscles =
      r.title_muscle_groups && r.title_muscle_groups.length
        ? r.title_muscle_groups
        : inferMusclesFromExercises(r.exercise_muscles ?? []);
    if (!muscles.length) continue;
    const day = classifyPplDay(muscles);
    if (day === "Other" || day === "Cardio") continue;
    if (!lastDone.has(day)) lastDone.set(day, r.performed_on);
  }

  const rotation: PplDay[] = ["Push", "Pull", "Legs"];
  let due: PplDay | null = null;
  let oldest: string | null = null;
  for (const day of rotation) {
    const when = lastDone.get(day);
    if (!when) {
      due = day;
      break;
    }
    if (oldest == null || when < oldest) {
      oldest = when;
      due = day;
    }
  }

  const match = pickTemplateForDay(templates, due, style);
  if (!match) {
    const first = templates[0]!;
    return {
      templateId: first.id,
      templateName: first.name,
      reason: "No clear rotation signal — start with your first template",
      dueDay: due,
      recentTitles,
    };
  }

  const last = due ? lastDone.get(due) : null;
  const reason = last
    ? `${due} looks due (last ${last}). Recent: ${recentTitles.slice(0, 3).join(" · ") || "—"}`
    : `${due ?? match.name} hasn't shown up in the last 3 weeks`;

  return {
    templateId: match.id,
    templateName: match.name,
    reason,
    dueDay: due,
    recentTitles,
  };
}

function pickTemplateForDay(
  templates: TemplateRow[],
  due: PplDay | null,
  style: "muscle_list" | "ppl",
): TemplateRow | null {
  if (!due) return templates[0] ?? null;

  const wanted =
    style === "ppl"
      ? due
      : formatSessionTitle(
          due === "Push"
            ? ["chest", "triceps"]
            : due === "Pull"
              ? ["biceps", "lats"]
              : ["quads", "hamstrings"],
          "muscle_list",
        );

  const exact = templates.find((t) => t.name.toLowerCase() === wanted.toLowerCase());
  if (exact) return exact;

  const fuzzy = templates.find((t) => {
    const n = t.name.toLowerCase();
    if (due === "Push") return /push|chest|tricep/.test(n);
    if (due === "Pull") return /pull|back|bicep/.test(n);
    if (due === "Legs") return /leg|squat|quad|glute/.test(n);
    if (due === "Upper") return /upper|shoulder/.test(n);
    return false;
  });
  return fuzzy ?? templates[0] ?? null;
}
