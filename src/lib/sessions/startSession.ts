import type pg from "pg";
import { muscleGroupsFromTitle, type MuscleGroup } from "../catalog/muscleGroups";
import { LOCAL_SEED_USER_ID } from "../db/seed";
import { getTemplate } from "../templates/templates";
import { workoutPath } from "../workouts/paths";
import {
  formatSessionTitle,
  inferMusclesFromExercises,
  resolveSessionTitleStyle,
} from "./naming";
import { invalidateUserHistoryCache } from "./historyCache";
import { suggestFirstSet } from "./suggestions";
import { isPublishedWorkoutStatus } from "./workoutStatus";

export type SessionLaunchStatus = "in_progress" | "planned";

export interface SessionExercisePlanItem {
  exerciseId: string;
  variantId?: string | null;
  defaultSets?: number | null;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
  notes?: string | null;
}

export interface StartSessionOpts {
  templateId: string;
  performedOn: string;
  title?: string;
  /** Default in_progress (start now). Use planned for a future/scheduled day. */
  status?: SessionLaunchStatus;
  /** Override template variant per template_exercise id or exercise position (1-based). */
  variantOverrides?: { templateExerciseId?: string; position?: number; variantId: string | null }[];
  /**
   * Optional full plan for today. When provided (even empty→error), replaces the template
   * exercise list so you can add/remove moves before starting.
   */
  exercisePlan?: SessionExercisePlanItem[];
  /**
   * When true (default), reuse the existing same-day workout instead of creating session #2.
   */
  mergeSameDay?: boolean;
}

export interface StartSessionResult {
  workoutId: string;
  performedOn: string;
  sessionOrdinal: number;
  status: SessionLaunchStatus;
  path: string;
  sessionPath: string;
  templateId: string;
  templateName: string;
  merged: boolean;
  exercises: {
    workoutExerciseId: string;
    exerciseId: string;
    exerciseName: string;
    variantId: string | null;
    variantName: string | null;
    defaultSets: number | null;
    targetRepsMin: number | null;
    targetRepsMax: number | null;
    suggestion: Awaited<ReturnType<typeof suggestFirstSet>>;
  }[];
}

type PlanBlock = {
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  position: number;
  defaultSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  notes: string | null;
};

async function resolvePlanBlocks(
  client: pg.PoolClient,
  userId: string,
  template: NonNullable<Awaited<ReturnType<typeof getTemplate>>>,
  opts: StartSessionOpts,
): Promise<PlanBlock[]> {
  const planBlocks: PlanBlock[] = [];
  if (opts.exercisePlan) {
    if (!opts.exercisePlan.length) throw new Error("Add at least one exercise to start");
    let pos = 1;
    for (const item of opts.exercisePlan) {
      const { rows: exRows } = await client.query<{ name: string }>(
        `SELECT canonical_name AS name FROM exercises
         WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
        [item.exerciseId, userId],
      );
      if (!exRows[0]) throw new Error("Exercise not found in plan");
      let variantId = item.variantId ?? null;
      let variantName: string | null = null;
      if (variantId) {
        const { rows: vrows } = await client.query<{ name: string }>(
          `SELECT name FROM exercise_variants
           WHERE id = $1::uuid AND exercise_id = $2::uuid AND user_id = $3::uuid`,
          [variantId, item.exerciseId, userId],
        );
        if (!vrows[0]) throw new Error(`Setup not found for ${exRows[0].name}`);
        variantName = vrows[0].name;
      }
      planBlocks.push({
        exerciseId: item.exerciseId,
        exerciseName: exRows[0].name,
        variantId,
        variantName,
        position: pos++,
        defaultSets: item.defaultSets ?? null,
        targetRepsMin: item.targetRepsMin ?? null,
        targetRepsMax: item.targetRepsMax ?? null,
        notes: item.notes ?? null,
      });
    }
    return planBlocks;
  }

  for (const block of template.exercises) {
    const override = opts.variantOverrides?.find(
      (o) => o.templateExerciseId === block.id || o.position === block.position,
    );
    let variantId = override ? override.variantId : block.variantId;
    let variantName = block.variantName;

    if (override && override.variantId) {
      const { rows: vrows } = await client.query<{ name: string }>(
        `SELECT name FROM exercise_variants
         WHERE id = $1::uuid AND exercise_id = $2::uuid AND user_id = $3::uuid`,
        [override.variantId, block.exerciseId, userId],
      );
      if (!vrows[0]) throw new Error(`Variant not found for ${block.exerciseName}`);
      variantName = vrows[0].name;
      variantId = override.variantId;
    } else if (override && override.variantId === null) {
      variantId = null;
      variantName = null;
    }

    planBlocks.push({
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      variantId: variantId ?? null,
      variantName: variantName ?? null,
      position: block.position,
      defaultSets: block.defaultSets,
      targetRepsMin: block.targetRepsMin,
      targetRepsMax: block.targetRepsMax,
      notes: block.notes,
    });
  }
  return planBlocks;
}

async function insertPlanExercises(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  planBlocks: PlanBlock[],
): Promise<StartSessionResult["exercises"]> {
  const out: StartSessionResult["exercises"] = [];
  for (const block of planBlocks) {
    const { rows: weRows } = await client.query<{ id: string }>(
      `INSERT INTO workout_exercises (
         workout_id, exercise_id, variant_id, exercise_order, original_label,
         qualifiers, resolution, notes
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4, $5,
         '{}', 'user_created', $6
       )
       RETURNING id::text`,
      [
        workoutId,
        block.exerciseId,
        block.variantId,
        block.position,
        block.variantName ? `${block.exerciseName} · ${block.variantName}` : block.exerciseName,
        block.notes,
      ],
    );

    const suggestion = await suggestFirstSet(client, userId, {
      exerciseId: block.exerciseId,
      variantId: block.variantId,
      exerciseName: block.exerciseName,
    });

    out.push({
      workoutExerciseId: weRows[0]!.id,
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      variantId: block.variantId,
      variantName: block.variantName,
      defaultSets: block.defaultSets,
      targetRepsMin: block.targetRepsMin,
      targetRepsMax: block.targetRepsMax,
      suggestion,
    });
  }
  return out;
}

async function loadExerciseResults(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  templateId: string | null,
): Promise<StartSessionResult["exercises"]> {
  const { rows: blocks } = await client.query<{
    id: string;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    variant_name: string | null;
    default_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
  }>(
    `SELECT we.id::text, we.exercise_id::text, e.canonical_name AS exercise_name,
            we.variant_id::text, v.name AS variant_name,
            te.default_sets, te.target_reps_min, te.target_reps_max
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     LEFT JOIN workout_template_exercises te
       ON te.template_id = $2::uuid AND te.position = we.exercise_order
     WHERE we.workout_id = $1::uuid AND we.skipped_at IS NULL
     ORDER BY we.exercise_order`,
    [workoutId, templateId],
  );

  const out: StartSessionResult["exercises"] = [];
  for (const b of blocks) {
    const suggestion = await suggestFirstSet(client, userId, {
      exerciseId: b.exercise_id,
      variantId: b.variant_id,
      exerciseName: b.exercise_name,
    });
    out.push({
      workoutExerciseId: b.id,
      exerciseId: b.exercise_id,
      exerciseName: b.exercise_name,
      variantId: b.variant_id,
      variantName: b.variant_name,
      defaultSets: b.default_sets,
      targetRepsMin: b.target_reps_min,
      targetRepsMax: b.target_reps_max,
      suggestion,
    });
  }
  return out;
}

/**
 * Clear workout exercises that have no logged sets (safe plan replace).
 * Exercises with sets are kept so imports aren't wiped.
 */
async function clearUnsetPlanExercises(client: pg.PoolClient, workoutId: string): Promise<void> {
  await client.query(
    `DELETE FROM workout_exercises we
     WHERE we.workout_id = $1::uuid
       AND NOT EXISTS (
         SELECT 1 FROM workout_sets ws WHERE ws.workout_exercise_id = we.id
       )`,
    [workoutId],
  );
}

async function nextExerciseOrder(client: pg.PoolClient, workoutId: string): Promise<number> {
  const { rows } = await client.query<{ next: string }>(
    `SELECT coalesce(max(exercise_order), 0) + 1 AS next
     FROM workout_exercises WHERE workout_id = $1::uuid`,
    [workoutId],
  );
  return Number(rows[0]!.next);
}

/**
 * Instantiate a template as an in_progress or planned workout for `performedOn`.
 * Validates the plan before writing. Reuses the same-day workout when present
 * so you don't get session #2 for one training day.
 */
export async function startSessionFromTemplate(
  client: pg.PoolClient,
  userId: string,
  opts: StartSessionOpts,
): Promise<StartSessionResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.performedOn)) {
    throw new Error("performedOn must be YYYY-MM-DD");
  }

  const status: SessionLaunchStatus = opts.status === "planned" ? "planned" : "in_progress";
  const mergeSameDay = opts.mergeSameDay !== false;
  const template = await getTemplate(client, userId, opts.templateId);
  if (!template) throw new Error("Template not found");
  if (!template.exercises.length) throw new Error("Template has no exercises");

  // Resolve plan first — never insert a workout if the plan would fail.
  const planBlocks = await resolvePlanBlocks(client, userId, template, opts);
  if (!planBlocks.length) throw new Error("Add at least one exercise to start");

  const { rows: prefRows } = await client.query<{ preferences: Record<string, unknown> }>(
    `SELECT preferences FROM users WHERE id = $1::uuid`,
    [userId],
  );
  const titleStyle = resolveSessionTitleStyle(prefRows[0]?.preferences, {
    isSeedUser: userId === LOCAL_SEED_USER_ID,
  });

  let resolvedTitle = opts.title?.trim() || template.name;
  if (!opts.title?.trim()) {
    const { rows: muscleRows } = await client.query<{ primary_muscle_group: MuscleGroup }>(
      `SELECT primary_muscle_group FROM exercises WHERE id = ANY($1::uuid[])`,
      [planBlocks.map((e) => e.exerciseId)],
    );
    const inferred = inferMusclesFromExercises(muscleRows.map((r) => r.primary_muscle_group));
    if (inferred.length) {
      resolvedTitle = formatSessionTitle(inferred, titleStyle, { titleRaw: template.name });
    }
  }

  let workoutId: string;
  let sessionOrdinal: number;
  let merged = false;

  if (mergeSameDay) {
    // Only merge into drafts. Never touch a published/import row for that day.
    const { rows: draftRows } = await client.query<{
      id: string;
      session_ordinal: number;
      status: string;
      exercise_count: string;
      set_count: string;
    }>(
      `SELECT w.id::text, w.session_ordinal, w.status::text,
              (SELECT count(*)::text FROM workout_exercises we
               WHERE we.workout_id = w.id AND we.skipped_at IS NULL) AS exercise_count,
              (SELECT count(*)::text FROM workout_sets ws
               JOIN workout_exercises we ON we.id = ws.workout_exercise_id
               WHERE we.workout_id = w.id) AS set_count
       FROM workouts w
       WHERE w.user_id = $1::uuid
         AND w.performed_on = $2::date
         AND w.status IN ('planned', 'in_progress')
       ORDER BY
         CASE w.status WHEN 'in_progress' THEN 0 ELSE 1 END,
         w.session_ordinal ASC
       LIMIT 1`,
      [userId, opts.performedOn],
    );

    const { rows: publishedRows } = await client.query<{ id: string }>(
      `SELECT id::text FROM workouts
       WHERE user_id = $1::uuid
         AND performed_on = $2::date
         AND status IN (
           'historical_unclassified',
           'completed_as_prescribed',
           'modified',
           'supplemental'
         )
       LIMIT 1`,
      [userId, opts.performedOn],
    );

    if (draftRows[0]) {
      merged = true;
      workoutId = draftRows[0].id;
      sessionOrdinal = draftRows[0].session_ordinal;
      const exCount = Number(draftRows[0].exercise_count);

      await client.query(
        `UPDATE workouts
         SET title_raw = $2,
             status = $3::workout_status,
             template_id = $4::uuid,
             source = CASE WHEN source = 'import' THEN source ELSE 'template' END,
             counts_toward_rotation = true,
             updated_at = now()
         WHERE id = $1::uuid`,
        [workoutId, resolvedTitle, status, template.id],
      );

      if (exCount === 0) {
        await clearUnsetPlanExercises(client, workoutId);
        const startOrder = await nextExerciseOrder(client, workoutId);
        const toInsert =
          startOrder === 1
            ? planBlocks
            : planBlocks.map((b, i) => ({ ...b, position: startOrder + i }));
        await insertPlanExercises(client, userId, workoutId, toInsert);
      } else {
        const { rows: existing } = await client.query<{ exercise_id: string; variant_id: string | null }>(
          `SELECT exercise_id::text, variant_id::text
           FROM workout_exercises
           WHERE workout_id = $1::uuid AND skipped_at IS NULL`,
          [workoutId],
        );
        const present = new Set(existing.map((row) => `${row.exercise_id}:${row.variant_id ?? ""}`));
        const missing = planBlocks.filter((block) => !present.has(`${block.exerciseId}:${block.variantId ?? ""}`));
        if (missing.length) {
          const startOrder = await nextExerciseOrder(client, workoutId);
          await insertPlanExercises(
            client,
            userId,
            workoutId,
            missing.map((block, index) => ({ ...block, position: startOrder + index })),
          );
        }
      }
    } else if (publishedRows[0]) {
      // Import / published day already exists — don't spawn a twin draft.
      throw new Error(
        "This day already has a logged workout. Open it from History → Edit in Train, or pick another date.",
      );
    }
  }

  if (!merged) {
    const { rows: ordinalRows } = await client.query<{ next: string }>(
      `SELECT coalesce(max(session_ordinal), 0) + 1 AS next
       FROM workouts WHERE user_id = $1::uuid AND performed_on = $2::date`,
      [userId, opts.performedOn],
    );
    sessionOrdinal = Number(ordinalRows[0]!.next);

    const { rows: workoutRows } = await client.query<{ id: string }>(
      `INSERT INTO workouts (
         user_id, performed_on, session_ordinal, date_certainty, original_date_text,
         title_raw, status, source, review_state, template_id, counts_toward_rotation
       ) VALUES (
         $1::uuid, $2::date, $3, 'explicit_year', $2,
         $4, $5::workout_status, 'template', 'auto_accepted', $6::uuid, true
       )
       RETURNING id::text`,
      [userId, opts.performedOn, sessionOrdinal, resolvedTitle, status, template.id],
    );
    workoutId = workoutRows[0]!.id;
    await insertPlanExercises(client, userId, workoutId, planBlocks);
  }

  const exercises = await loadExerciseResults(client, userId, workoutId!, template.id);

  return {
    workoutId: workoutId!,
    performedOn: opts.performedOn,
    sessionOrdinal: sessionOrdinal!,
    status,
    path: workoutPath(opts.performedOn, sessionOrdinal!),
    sessionPath: `/session/${workoutId!}`,
    templateId: template.id,
    templateName: template.name,
    merged,
    exercises,
  };
}

/**
 * If a planned/in-progress session has a template but zero exercises (orphan from a
 * failed start), copy the template plan in. Safe no-op otherwise.
 * Works for any calendar day — not date-specific.
 */
export async function healEmptySessionFromTemplate(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<boolean> {
  const { rows } = await client.query<{
    template_id: string | null;
    status: string;
    exercise_count: string;
  }>(
    `SELECT w.template_id::text, w.status::text,
            (SELECT count(*)::text FROM workout_exercises we
             WHERE we.workout_id = w.id AND we.skipped_at IS NULL) AS exercise_count
     FROM workouts w
     WHERE w.id = $1::uuid AND w.user_id = $2::uuid`,
    [workoutId, userId],
  );
  const head = rows[0];
  if (!head?.template_id) return false;
  if (!["planned", "in_progress"].includes(head.status)) return false;
  if (Number(head.exercise_count) > 0) return false;

  const template = await getTemplate(client, userId, head.template_id);
  if (!template?.exercises.length) return false;

  const planBlocks = await resolvePlanBlocks(client, userId, template, {
    templateId: template.id,
    performedOn: "1970-01-01", // unused when only building from template
  });
  await insertPlanExercises(client, userId, workoutId, planBlocks);
  return true;
}

/** Heal every empty planned/in_progress session for a user (any performed_on). */
export async function healEmptySessionsForUser(
  client: pg.PoolClient,
  userId: string,
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT w.id::text
     FROM workouts w
     WHERE w.user_id = $1::uuid
       AND w.status IN ('planned', 'in_progress')
       AND w.template_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM workout_exercises we
         WHERE we.workout_id = w.id AND we.skipped_at IS NULL
       )`,
    [userId],
  );
  let healed = 0;
  for (const row of rows) {
    if (await healEmptySessionFromTemplate(client, userId, row.id)) healed += 1;
  }
  return healed;
}

export async function promoteWorkoutToSession(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  status: SessionLaunchStatus = "in_progress",
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE workouts
     SET editing_from_status = CASE
           WHEN status IN (
             'historical_unclassified',
             'completed_as_prescribed',
             'modified',
             'supplemental'
           ) THEN status
           ELSE editing_from_status
         END,
         status = $3::workout_status,
         updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status NOT IN ('skipped')`,
    [workoutId, userId, status],
  );
  if ((rowCount ?? 0) > 0) invalidateUserHistoryCache(userId);
  return (rowCount ?? 0) > 0;
}

export async function updateSessionTitle(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  rawTitle: string,
): Promise<{ title: string } | null> {
  const title = rawTitle.trim();
  if (!title) throw new Error("Title cannot be empty");
  if (title.length > 120) throw new Error("Title is too long");

  const muscles = muscleGroupsFromTitle(title);
  const { rows } = await client.query<{ title_raw: string }>(
    `UPDATE workouts
     SET title_raw = $3,
         title_muscle_groups = $4::muscle_group[],
         updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status <> 'skipped'
     RETURNING title_raw`,
    [workoutId, userId, title, muscles],
  );
  if (rows[0]) invalidateUserHistoryCache(userId);
  return rows[0] ? { title: rows[0].title_raw } : null;
}

async function detectSessionPublishStatus(
  client: pg.PoolClient,
  workoutId: string,
): Promise<"completed_as_prescribed" | "modified"> {
  const { rows: skippedRows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n
     FROM workout_exercises
     WHERE workout_id = $1::uuid AND skipped_at IS NOT NULL`,
    [workoutId],
  );
  if (Number(skippedRows[0]?.n ?? 0) > 0) return "modified";

  const { rows: head } = await client.query<{ template_id: string | null }>(
    `SELECT template_id::text FROM workouts WHERE id = $1::uuid`,
    [workoutId],
  );
  const templateId = head[0]?.template_id;
  if (!templateId) return "completed_as_prescribed";

  const { rows: plan } = await client.query<{ exercise_id: string }>(
    `SELECT exercise_id::text FROM workout_template_exercises
     WHERE template_id = $1::uuid ORDER BY position`,
    [templateId],
  );
  const { rows: actual } = await client.query<{ exercise_id: string }>(
    `SELECT exercise_id::text FROM workout_exercises
     WHERE workout_id = $1::uuid AND skipped_at IS NULL ORDER BY exercise_order`,
    [workoutId],
  );
  if (plan.length !== actual.length) return "modified";
  for (let i = 0; i < plan.length; i++) {
    if (plan[i]!.exercise_id !== actual[i]!.exercise_id) return "modified";
  }
  return "completed_as_prescribed";
}

export async function completeSession(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  status?: "completed_as_prescribed" | "modified",
): Promise<"completed_as_prescribed" | "modified" | null> {
  const resolved = status ?? (await detectSessionPublishStatus(client, workoutId));
  const { rowCount } = await client.query(
    `UPDATE workouts
     SET status = $3::workout_status,
         editing_from_status = NULL,
         updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status IN ('in_progress', 'planned')`,
    [workoutId, userId, resolved],
  );
  if ((rowCount ?? 0) > 0) {
    invalidateUserHistoryCache(userId);
    return resolved;
  }
  return null;
}

export type SkipSessionResult =
  | { kind: "skipped" }
  | { kind: "restored"; status: string; historyPath: string };

export async function skipSession(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<SkipSessionResult | null> {
  const { rows } = await client.query<{
    status: string;
    performed_on: string;
    session_ordinal: number;
    restored: boolean;
  }>(
    `UPDATE workouts
     SET status = CASE
           WHEN editing_from_status IN (
             'historical_unclassified',
             'completed_as_prescribed',
             'modified',
             'supplemental'
           ) THEN editing_from_status
           ELSE 'skipped'::workout_status
         END,
         counts_toward_rotation = CASE
           WHEN editing_from_status IN (
             'historical_unclassified',
             'completed_as_prescribed',
             'modified',
             'supplemental'
           ) THEN counts_toward_rotation
           ELSE false
         END,
         editing_from_status = NULL,
         updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status IN ('planned', 'in_progress')
     RETURNING status::text, performed_on::text, session_ordinal,
               (status <> 'skipped') AS restored`,
    [workoutId, userId],
  );
  const row = rows[0];
  if (!row) return null;
  invalidateUserHistoryCache(userId);
  if (row.restored && isPublishedWorkoutStatus(row.status)) {
    return {
      kind: "restored",
      status: row.status,
      historyPath: workoutPath(row.performed_on, row.session_ordinal),
    };
  }
  return { kind: "skipped" };
}

export async function getActiveSession(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<{
  workoutId: string;
  performedOn: string;
  status: string;
  title: string | null;
  templateId: string | null;
  templateName: string | null;
  sessionOrdinal: number;
  editingFromStatus: string | null;
  exercises: {
    workoutExerciseId: string;
    exerciseId: string;
    exerciseName: string;
    variantId: string | null;
    variantName: string | null;
    originalLabel: string | null;
    supersetGroupId: string | null;
    order: number;
    defaultSets: number | null;
    targetRepsMin: number | null;
    targetRepsMax: number | null;
    sets: {
      id: string;
      setNumber: number;
      segmentIndex: number;
      dropSegment: number | null;
      segmentKind: string;
      weight: number | null;
      reps: number | null;
      weightUnit: string;
      weightKind: string;
    }[];
    suggestion: Awaited<ReturnType<typeof suggestFirstSet>>;
  }[];
} | null> {
  const { rows } = await client.query<{
    id: string;
    performed_on: string;
    status: string;
    title_raw: string | null;
    template_id: string | null;
    template_name: string | null;
    session_ordinal: number;
    editing_from_status: string | null;
  }>(
    `SELECT w.id::text, w.performed_on::text, w.status::text, w.title_raw,
            w.template_id::text, t.name AS template_name, w.session_ordinal,
            w.editing_from_status::text
     FROM workouts w
     LEFT JOIN workout_templates t ON t.id = w.template_id
     WHERE w.id = $1::uuid AND w.user_id = $2::uuid`,
    [workoutId, userId],
  );
  const head = rows[0];
  if (!head) return null;

  if (["planned", "in_progress"].includes(head.status)) {
    await healEmptySessionFromTemplate(client, userId, workoutId);
  }

  const { rows: blocks } = await client.query<{
    id: string;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    variant_name: string | null;
    original_label: string | null;
    superset_group_id: string | null;
    exercise_order: number;
    default_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
  }>(
    `SELECT we.id::text, we.exercise_id::text, e.canonical_name AS exercise_name,
            we.variant_id::text, v.name AS variant_name, we.original_label,
            we.superset_group_id::text,
            we.exercise_order, te.default_sets, te.target_reps_min, te.target_reps_max
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     LEFT JOIN workout_template_exercises te
       ON te.template_id = $2::uuid AND te.position = we.exercise_order
     WHERE we.workout_id = $1::uuid
       AND we.skipped_at IS NULL
     ORDER BY we.exercise_order`,
    [workoutId, head.template_id],
  );

  // Load all sets (including drop segments) in ONE query instead of N+1 per exercise.
  const blockIds = blocks.map((b) => b.id);
  const setsByBlock = new Map<
    string,
    {
      id: string;
      set_number: number;
      segment_index: number;
      drop_segment: number | null;
      segment_kind: string;
      weight_logged: string | null;
      reps: string | null;
      weight_unit: string;
      weight_kind: string;
    }[]
  >();
  if (blockIds.length > 0) {
    const { rows: allSets } = await client.query<{
      workout_exercise_id: string;
      id: string;
      set_number: number;
      segment_index: number;
      drop_segment: number | null;
      segment_kind: string;
      weight_logged: string | null;
      reps: string | null;
      weight_unit: string;
      weight_kind: string;
    }>(
      `SELECT workout_exercise_id::text, id::text, set_number, segment_index,
              drop_segment, segment_kind::text, weight_logged::text, reps::text,
              weight_unit::text, weight_kind::text
       FROM workout_sets
       WHERE workout_exercise_id = ANY($1::uuid[])
       ORDER BY set_number, segment_index`,
      [blockIds],
    );
    for (const s of allSets) {
      const list = setsByBlock.get(s.workout_exercise_id) ?? [];
      list.push(s);
      setsByBlock.set(s.workout_exercise_id, list);
    }
  }

  const exercises = [];
  for (const b of blocks) {
    const sets = setsByBlock.get(b.id) ?? [];
    const suggestion = await suggestFirstSet(client, userId, {
      exerciseId: b.exercise_id,
      variantId: b.variant_id,
      exerciseName: b.exercise_name,
    });

    exercises.push({
      workoutExerciseId: b.id,
      exerciseId: b.exercise_id,
      exerciseName: b.exercise_name,
      variantId: b.variant_id,
      variantName: b.variant_name,
      originalLabel: b.original_label,
      supersetGroupId: b.superset_group_id,
      order: b.exercise_order,
      defaultSets: b.default_sets,
      targetRepsMin: b.target_reps_min,
      targetRepsMax: b.target_reps_max,
      sets: sets.map((s) => ({
        id: s.id,
        setNumber: s.set_number,
        segmentIndex: s.segment_index,
        dropSegment: s.drop_segment,
        segmentKind: s.segment_kind,
        weight: s.weight_logged != null ? Number(s.weight_logged) : null,
        reps: s.reps != null ? Number(s.reps) : null,
        weightUnit: s.weight_unit,
        weightKind: s.weight_kind,
      })),
      suggestion,
    });
  }

  return {
    workoutId: head.id,
    performedOn: head.performed_on,
    status: head.status,
    title: head.title_raw,
    templateId: head.template_id,
    templateName: head.template_name,
    sessionOrdinal: head.session_ordinal,
    editingFromStatus: head.editing_from_status,
    exercises,
  };
}
