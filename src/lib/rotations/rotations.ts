import type pg from "pg";
import { listTemplates, type TemplateRow } from "../templates/templates";
import { matchTemplateForTitle } from "../sessions/suggestToday";
import {
  addDaysIso,
  DEFAULT_USER_TIMEZONE,
  isoWeekday,
  isoWeekdayName,
  todayIso,
} from "../workouts/paths";
import {
  inferSequenceRotation,
  inferWeekdayRotation,
  nextPosition,
  type FrequencyRules,
  type InferredRotation,
  type RotationMode,
  type WeekdayRule,
} from "./inferRotation";

export type ModifiedWorkoutRule = "advance" | "repeat";

export interface RotationStepRow {
  id: string;
  templateId: string;
  templateName: string;
  exerciseCount: number;
  position: number;
  weekday: number | null;
  label: string;
}

export interface RotationBoardDay {
  weekday: number;
  date: string;
  weekdayName: string;
  label: string;
  templateId: string | null;
  templateName: string | null;
  stepId: string | null;
  isToday: boolean;
  done: boolean;
}

export interface ActiveRotation {
  id: string;
  name: string;
  mode: RotationMode;
  modifiedWorkoutRule: ModifiedWorkoutRule;
  currentPosition: number;
  cycleCount: number;
  steps: RotationStepRow[];
  week: RotationBoardDay[];
  today: {
    label: string;
    templateId: string | null;
    templateName: string | null;
    reason: string;
    alreadyLogged: boolean;
  } | null;
}

interface RotationHead {
  id: string;
  name: string;
  frequency_rules: FrequencyRules;
  modified_workout_rule: ModifiedWorkoutRule;
  current_position: number;
  cycle_count: number;
}

function rulesOf(raw: FrequencyRules | null | undefined): FrequencyRules {
  if (!raw || (raw.mode !== "weekday" && raw.mode !== "sequence")) return { mode: "sequence" };
  return raw;
}

function mondayOf(iso: string): string {
  const dow = isoWeekday(iso);
  return addDaysIso(iso, dow === 0 ? -6 : 1 - dow);
}

async function userTimeZone(client: pg.PoolClient, userId: string): Promise<string> {
  const { rows } = await client.query<{ timezone: string | null }>(
    `SELECT timezone FROM users WHERE id = $1::uuid`,
    [userId],
  );
  return rows[0]?.timezone?.trim() || DEFAULT_USER_TIMEZONE;
}

async function loadHistoryForInfer(
  client: pg.PoolClient,
  userId: string,
  asOf: string,
): Promise<{ title: string; performedOn: string; weekday: number }[]> {
  const from = addDaysIso(asOf, -365);
  const { rows } = await client.query<{ title: string; performed_on: string; weekday: string }>(
    `SELECT COALESCE(NULLIF(trim(title_raw), ''), '(untitled)') AS title,
            performed_on::text AS performed_on,
            extract(dow from performed_on)::int::text AS weekday
     FROM workouts
     WHERE user_id = $1::uuid
       AND status NOT IN ('planned', 'skipped', 'in_progress')
       AND performed_on >= $2::date
       AND performed_on < $3::date
     ORDER BY performed_on ASC`,
    [userId, from, asOf],
  );
  return rows.map((r) => ({
    title: r.title,
    performedOn: r.performed_on,
    weekday: Number(r.weekday),
  }));
}

async function recentMatchedTemplateIds(
  client: pg.PoolClient,
  userId: string,
  templates: TemplateRow[],
  asOf: string,
): Promise<string[]> {
  const { rows } = await client.query<{ title: string; template_id: string | null }>(
    `SELECT COALESCE(NULLIF(trim(title_raw), ''), '(untitled)') AS title,
            template_id::text
     FROM workouts
     WHERE user_id = $1::uuid
       AND status NOT IN ('planned', 'skipped', 'in_progress')
       AND performed_on < $2::date
     ORDER BY performed_on DESC, session_ordinal DESC
     LIMIT 40`,
    [userId, asOf],
  );
  const ids: string[] = [];
  for (const row of rows) {
    const id = row.template_id && templates.some((t) => t.id === row.template_id)
      ? row.template_id
      : matchTemplateForTitle(templates, row.title)?.id;
    if (id) ids.push(id);
  }
  return ids;
}

async function insertRotation(
  client: pg.PoolClient,
  userId: string,
  inferred: InferredRotation,
): Promise<string> {
  await client.query(
    `UPDATE training_rotations SET is_active = false, updated_at = now()
     WHERE user_id = $1::uuid AND is_active`,
    [userId],
  );
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO training_rotations (
       user_id, name, is_active, frequency_rules, modified_workout_rule, current_position, cycle_count
     ) VALUES ($1::uuid, $2, true, $3::jsonb, 'advance', 1, 0)
     ON CONFLICT (user_id, name) DO UPDATE
       SET is_active = true,
           frequency_rules = EXCLUDED.frequency_rules,
           current_position = 1,
           cycle_count = 0,
           updated_at = now()
     RETURNING id::text`,
    [userId, inferred.name, JSON.stringify(inferred.rules)],
  );
  const rotationId = rows[0]!.id;
  await client.query(`DELETE FROM training_rotation_steps WHERE rotation_id = $1::uuid`, [rotationId]);
  for (const [index, step] of inferred.steps.entries()) {
    await client.query(
      `INSERT INTO training_rotation_steps (user_id, rotation_id, template_id, position, weekday)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
      [userId, rotationId, step.templateId, index + 1, step.weekday],
    );
  }
  return rotationId;
}

export async function seedRotationFromHistory(
  client: pg.PoolClient,
  userId: string,
  opts?: { asOf?: string },
): Promise<ActiveRotation | null> {
  const timeZone = await userTimeZone(client, userId);
  const asOf = opts?.asOf && /^\d{4}-\d{2}-\d{2}$/.test(opts.asOf) ? opts.asOf : todayIso(timeZone);
  const templates = await listTemplates(client, userId);
  if (!templates.length) return null;
  const history = await loadHistoryForInfer(client, userId, asOf);
  const inferred =
    inferWeekdayRotation(templates, history) ??
    inferSequenceRotation(templates, await recentMatchedTemplateIds(client, userId, templates, asOf));
  if (!inferred) return null;
  await insertRotation(client, userId, inferred);
  return loadActiveRotation(client, userId, { asOf });
}

export async function ensureActiveRotation(
  client: pg.PoolClient,
  userId: string,
  opts?: { asOf?: string },
): Promise<ActiveRotation | null> {
  const existing = await loadActiveRotation(client, userId, opts);
  if (existing) return existing;
  return seedRotationFromHistory(client, userId, opts);
}

async function loadSteps(
  client: pg.PoolClient,
  userId: string,
  rotationId: string,
  rules: FrequencyRules,
): Promise<RotationStepRow[]> {
  const { rows } = await client.query<{
    id: string;
    template_id: string;
    template_name: string;
    exercise_count: string;
    position: number;
    weekday: number | null;
  }>(
    `SELECT s.id::text, s.template_id::text, t.name AS template_name,
            count(te.id)::text AS exercise_count, s.position, s.weekday
     FROM training_rotation_steps s
     JOIN workout_templates t ON t.id = s.template_id
     LEFT JOIN workout_template_exercises te ON te.template_id = t.id
     WHERE s.rotation_id = $1::uuid AND s.user_id = $2::uuid AND t.archived_at IS NULL
     GROUP BY s.id, t.name
     ORDER BY s.position`,
    [rotationId, userId],
  );
  return rows.map((r) => {
    const rule = rules.weekdays?.find((d) => d.weekday === r.weekday);
    return {
      id: r.id,
      templateId: r.template_id,
      templateName: r.template_name,
      exerciseCount: Number(r.exercise_count),
      position: r.position,
      weekday: r.weekday,
      label: rule?.label ?? r.template_name,
    };
  });
}

async function publishedOn(
  client: pg.PoolClient,
  userId: string,
  date: string,
): Promise<{ title: string; templateId: string | null } | null> {
  const { rows } = await client.query<{ title: string; template_id: string | null }>(
    `SELECT COALESCE(NULLIF(trim(title_raw), ''), '(untitled)') AS title, template_id::text
     FROM workouts
     WHERE user_id = $1::uuid
       AND performed_on = $2::date
       AND status NOT IN ('planned', 'skipped', 'in_progress')
     ORDER BY session_ordinal ASC
     LIMIT 1`,
    [userId, date],
  );
  const row = rows[0];
  if (!row) return null;
  return { title: row.title, templateId: row.template_id };
}

function dayDone(
  published: { title: string; templateId: string | null } | null,
  templateId: string | null,
  label: string,
): boolean {
  if (!published) return false;
  if (templateId && published.templateId === templateId) return true;
  return published.title.toLowerCase() === label.toLowerCase();
}

export async function loadActiveRotation(
  client: pg.PoolClient,
  userId: string,
  opts?: { asOf?: string },
): Promise<ActiveRotation | null> {
  const { rows } = await client.query<RotationHead>(
    `SELECT id::text, name, frequency_rules, modified_workout_rule::text,
            current_position, cycle_count
     FROM training_rotations
     WHERE user_id = $1::uuid AND is_active
     LIMIT 1`,
    [userId],
  );
  const head = rows[0];
  if (!head) return null;

  const rules = rulesOf(head.frequency_rules);
  const steps = await loadSteps(client, userId, head.id, rules);
  if (!steps.length) return null;

  const timeZone = await userTimeZone(client, userId);
  const asOf = opts?.asOf && /^\d{4}-\d{2}-\d{2}$/.test(opts.asOf) ? opts.asOf : todayIso(timeZone);
  const weekStart = mondayOf(asOf);
  const week: RotationBoardDay[] = [];

  if (rules.mode === "weekday") {
    const byWeekday = new Map((rules.weekdays ?? []).map((d) => [d.weekday, d]));
    for (let i = 0; i < 7; i++) {
      const date = addDaysIso(weekStart, i);
      const weekday = isoWeekday(date);
      const rule = byWeekday.get(weekday);
      const step = steps.find((s) => s.weekday === weekday) ?? null;
      const published = await publishedOn(client, userId, date);
      const label = rule?.label ?? step?.label ?? "Rest";
      week.push({
        weekday,
        date,
        weekdayName: isoWeekdayName(date),
        label,
        templateId: step?.templateId ?? rule?.templateId ?? null,
        templateName: step?.templateName ?? null,
        stepId: step?.id ?? null,
        isToday: date === asOf,
        done: dayDone(published, step?.templateId ?? null, label),
      });
    }
  }

  const todayPublished = await publishedOn(client, userId, asOf);
  const today = pickToday(rules, steps, head.current_position, asOf, todayPublished);

  return {
    id: head.id,
    name: head.name,
    mode: rules.mode,
    modifiedWorkoutRule: head.modified_workout_rule,
    currentPosition: Math.min(head.current_position, steps.length),
    cycleCount: head.cycle_count,
    steps,
    week,
    today,
  };
}

function pickToday(
  rules: FrequencyRules,
  steps: RotationStepRow[],
  currentPosition: number,
  asOf: string,
  published: { title: string; templateId: string | null } | null,
): ActiveRotation["today"] {
  if (rules.mode === "weekday") {
    const weekday = isoWeekday(asOf);
    const rule = rules.weekdays?.find((d) => d.weekday === weekday);
    const step = steps.find((s) => s.weekday === weekday);
    if (!rule && !step) {
      const next = nextWeekdayStep(steps, weekday);
      return {
        label: "Rest",
        templateId: null,
        templateName: next?.templateName ?? null,
        reason: next
          ? `No usual session today. Next on the split is ${next.label}.`
          : "No usual session today.",
        alreadyLogged: Boolean(published),
      };
    }
    const label = rule?.label ?? step!.label;
    const templateId = step?.templateId ?? null;
    const alreadyLogged = dayDone(published, templateId, label);
    if (alreadyLogged) {
      return {
        label,
        templateId,
        templateName: step?.templateName ?? null,
        reason: `${isoWeekdayName(asOf)} is already logged.`,
        alreadyLogged: true,
      };
    }
    if (!templateId) {
      return {
        label,
        templateId: null,
        templateName: null,
        reason: `${isoWeekdayName(asOf)}s are usually ${label}. There is no matching plan yet.`,
        alreadyLogged: false,
      };
    }
    return {
      label: step!.templateName,
      templateId,
      templateName: step!.templateName,
      reason: `${isoWeekdayName(asOf)}s on your split are ${label}.`,
      alreadyLogged: false,
    };
  }

  const step = steps.find((s) => s.position === currentPosition) ?? steps[0]!;
  const alreadyLogged = dayDone(published, step.templateId, step.label);
  return {
    label: step.templateName,
    templateId: step.templateId,
    templateName: step.templateName,
    reason: alreadyLogged
      ? `${step.templateName} is already logged today.`
      : `Next in your rotation is ${step.templateName}.`,
    alreadyLogged,
  };
}

function nextWeekdayStep(steps: RotationStepRow[], weekday: number): RotationStepRow | null {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const start = order.indexOf(weekday);
  for (let i = 1; i <= 7; i++) {
    const day = order[(start + i) % 7]!;
    const step = steps.find((s) => s.weekday === day);
    if (step) return step;
  }
  return null;
}

export async function updateRotation(
  client: pg.PoolClient,
  userId: string,
  rotationId: string,
  input: {
    name?: string;
    modifiedWorkoutRule?: ModifiedWorkoutRule;
    currentPosition?: number;
    steps?: { templateId: string; weekday?: number | null }[];
  },
): Promise<ActiveRotation> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id::text FROM training_rotations WHERE id = $1::uuid AND user_id = $2::uuid`,
    [rotationId, userId],
  );
  if (!rows[0]) throw new Error("Rotation not found");

  if (input.name?.trim()) {
    await client.query(
      `UPDATE training_rotations SET name = $3, updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotationId, userId, input.name.trim()],
    );
  }
  if (input.modifiedWorkoutRule === "advance" || input.modifiedWorkoutRule === "repeat") {
    await client.query(
      `UPDATE training_rotations SET modified_workout_rule = $3::modified_workout_rule, updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotationId, userId, input.modifiedWorkoutRule],
    );
  }
  if (input.steps) {
    if (!input.steps.length) throw new Error("A rotation needs at least one plan");
    const templates = await listTemplates(client, userId);
    for (const step of input.steps) {
      if (!templates.some((t) => t.id === step.templateId)) throw new Error("Unknown plan in rotation");
    }
    const { rows: currentRows } = await client.query<{ frequency_rules: FrequencyRules }>(
      `SELECT frequency_rules FROM training_rotations WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotationId, userId],
    );
    const previous = rulesOf(currentRows[0]?.frequency_rules);
    await client.query(`DELETE FROM training_rotation_steps WHERE rotation_id = $1::uuid`, [rotationId]);
    for (const [index, step] of input.steps.entries()) {
      await client.query(
        `INSERT INTO training_rotation_steps (user_id, rotation_id, template_id, position, weekday)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
        [userId, rotationId, step.templateId, index + 1, step.weekday ?? null],
      );
    }
    const rules: FrequencyRules = {
      mode: input.steps.some((s) => s.weekday != null) ? "weekday" : "sequence",
    };
    if (rules.mode === "weekday") {
      const kept = (previous.weekdays ?? []).filter(
        (day) => !input.steps!.some((step) => step.weekday === day.weekday),
      );
      const updated = input.steps
        .filter((s) => s.weekday != null)
        .map((s) => {
          const template = templates.find((t) => t.id === s.templateId)!;
          const prior = previous.weekdays?.find((day) => day.weekday === s.weekday);
          return {
            weekday: s.weekday!,
            label: prior?.templateId === template.id ? prior.label : template.name,
            templateId: template.id,
            count: prior?.count ?? 0,
            total: prior?.total ?? 0,
          } satisfies WeekdayRule;
        });
      rules.weekdays = [...kept, ...updated].sort((a, b) => a.weekday - b.weekday);
    }
    await client.query(
      `UPDATE training_rotations
       SET frequency_rules = $3::jsonb,
           current_position = LEAST(current_position, $4),
           updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotationId, userId, JSON.stringify(rules), input.steps.length],
    );
  }
  if (input.currentPosition != null) {
    await client.query(
      `UPDATE training_rotations
       SET current_position = GREATEST(1, $3), updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotationId, userId, input.currentPosition],
    );
  }

  const loaded = await loadActiveRotation(client, userId);
  if (!loaded) throw new Error("Rotation not found");
  return loaded;
}

/**
 * After a live session is published, move the rotation on.
 * History edits and imported days are left alone.
 */
export async function advanceRotationAfterPublish(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  status: "completed_as_prescribed" | "modified",
): Promise<void> {
  const { rows: workoutRows } = await client.query<{
    template_id: string | null;
    title_raw: string | null;
    performed_on: string;
    counts_toward_rotation: boolean | null;
  }>(
    `SELECT template_id::text, title_raw, performed_on::text, counts_toward_rotation
     FROM workouts
     WHERE id = $1::uuid AND user_id = $2::uuid`,
    [workoutId, userId],
  );
  const workout = workoutRows[0];
  if (!workout || workout.counts_toward_rotation === false) return;

  const rotation = await loadActiveRotation(client, userId, { asOf: workout.performed_on });
  if (!rotation) return;

  const templates = await listTemplates(client, userId);
  const matchedId =
    workout.template_id ??
    matchTemplateForTitle(templates, workout.title_raw ?? "")?.id ??
    null;
  const matched = rotation.steps.find((s) => s.templateId === matchedId) ?? null;
  if (!matched) return;

  if (status === "modified" && rotation.modifiedWorkoutRule === "repeat") {
    await client.query(
      `UPDATE training_rotations
       SET current_position = $3, updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotation.id, userId, matched.position],
    );
    return;
  }

  if (rotation.mode === "weekday") {
    const next = nextWeekdayStep(rotation.steps, isoWeekday(workout.performed_on));
    await client.query(
      `UPDATE training_rotations
       SET current_position = $3, updated_at = now()
       WHERE id = $1::uuid AND user_id = $2::uuid`,
      [rotation.id, userId, next?.position ?? matched.position],
    );
    return;
  }

  const advanced = nextPosition(matched.position, rotation.steps.length);
  await client.query(
    `UPDATE training_rotations
     SET current_position = $3,
         cycle_count = cycle_count + $4,
         updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid`,
    [rotation.id, userId, advanced.position, advanced.wrapped ? 1 : 0],
  );
}
