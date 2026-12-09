import type pg from "pg";
import type { MuscleGroup } from "../catalog/muscleGroups";
import { LOCAL_SEED_USER_ID } from "../db/seed";
import { getTemplate } from "../templates/templates";
import { workoutPath } from "../workouts/paths";
import {
  formatSessionTitle,
  inferMusclesFromExercises,
  resolveSessionTitleStyle,
} from "./naming";
import { suggestFirstSet } from "./suggestions";

export type SessionLaunchStatus = "in_progress" | "planned";

export interface StartSessionOpts {
  templateId: string;
  performedOn: string;
  title?: string;
  /** Default in_progress (start now). Use planned for a future/scheduled day. */
  status?: SessionLaunchStatus;
  /** Override template variant per template_exercise id or exercise position (1-based). */
  variantOverrides?: { templateExerciseId?: string; position?: number; variantId: string | null }[];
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

/**
 * Instantiate a template as an in-progress or planned workout for `performedOn`.
 * Blocks are created empty; first-set suggestions come from recent history.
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
  const template = await getTemplate(client, userId, opts.templateId);
  if (!template) throw new Error("Template not found");
  if (!template.exercises.length) throw new Error("Template has no exercises");

  const { rows: prefRows } = await client.query<{ preferences: Record<string, unknown> }>(
    `SELECT preferences FROM users WHERE id = $1::uuid`,
    [userId],
  );
  const titleStyle = resolveSessionTitleStyle(prefRows[0]?.preferences, {
    isSeedUser: userId === LOCAL_SEED_USER_ID,
  });

  // Prefer explicit title → template name (already style-aware for seeded) → infer from exercise muscles
  let resolvedTitle = opts.title?.trim() || template.name;
  if (!opts.title?.trim()) {
    const { rows: muscleRows } = await client.query<{ primary_muscle_group: MuscleGroup }>(
      `SELECT primary_muscle_group FROM exercises WHERE id = ANY($1::uuid[])`,
      [template.exercises.map((e) => e.exerciseId)],
    );
    const inferred = inferMusclesFromExercises(muscleRows.map((r) => r.primary_muscle_group));
    if (inferred.length) {
      resolvedTitle = formatSessionTitle(inferred, titleStyle, { titleRaw: template.name });
    }
  }

  const { rows: ordinalRows } = await client.query<{ next: string }>(
    `SELECT coalesce(max(session_ordinal), 0) + 1 AS next
     FROM workouts WHERE user_id = $1::uuid AND performed_on = $2::date`,
    [userId, opts.performedOn],
  );
  const sessionOrdinal = Number(ordinalRows[0]!.next);

  const { rows: workoutRows } = await client.query<{ id: string }>(
    `INSERT INTO workouts (
       user_id, performed_on, session_ordinal, date_certainty, original_date_text,
       title_raw, status, source, review_state, template_id, counts_toward_rotation
     ) VALUES (
       $1::uuid, $2::date, $3, 'explicit_year', $2,
       $4, $5::workout_status, 'template', 'auto_accepted', $6::uuid, true
     )
     RETURNING id::text`,
    [
      userId,
      opts.performedOn,
      sessionOrdinal,
      resolvedTitle,
      status,
      template.id,
    ],
  );
  const workoutId = workoutRows[0]!.id;

  const out: StartSessionResult["exercises"] = [];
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
        variantId,
        block.position,
        variantName ? `${block.exerciseName} · ${variantName}` : block.exerciseName,
        block.notes,
      ],
    );

    const suggestion = await suggestFirstSet(client, userId, {
      exerciseId: block.exerciseId,
      variantId,
      exerciseName: block.exerciseName,
    });

    out.push({
      workoutExerciseId: weRows[0]!.id,
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      variantId,
      variantName,
      defaultSets: block.defaultSets,
      targetRepsMin: block.targetRepsMin,
      targetRepsMax: block.targetRepsMax,
      suggestion,
    });
  }

  return {
    workoutId,
    performedOn: opts.performedOn,
    sessionOrdinal,
    status,
    path: workoutPath(opts.performedOn, sessionOrdinal),
    sessionPath: `/session/${workoutId}`,
    templateId: template.id,
    templateName: template.name,
    exercises: out,
  };
}

export async function completeSession(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  status: "completed_as_prescribed" | "modified" = "completed_as_prescribed",
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE workouts
     SET status = $3::workout_status, updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status IN ('in_progress', 'planned')`,
    [workoutId, userId, status],
  );
  return (rowCount ?? 0) > 0;
}

export async function skipSession(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE workouts
     SET status = 'skipped', counts_toward_rotation = false, updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
       AND status IN ('planned', 'in_progress')`,
    [workoutId, userId],
  );
  return (rowCount ?? 0) > 0;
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
  exercises: {
    workoutExerciseId: string;
    exerciseId: string;
    exerciseName: string;
    variantId: string | null;
    variantName: string | null;
    order: number;
    defaultSets: number | null;
    targetRepsMin: number | null;
    targetRepsMax: number | null;
    sets: {
      id: string;
      setNumber: number;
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
  }>(
    `SELECT w.id::text, w.performed_on::text, w.status::text, w.title_raw,
            w.template_id::text, t.name AS template_name, w.session_ordinal
     FROM workouts w
     LEFT JOIN workout_templates t ON t.id = w.template_id
     WHERE w.id = $1::uuid AND w.user_id = $2::uuid`,
    [workoutId, userId],
  );
  const head = rows[0];
  if (!head) return null;

  const { rows: blocks } = await client.query<{
    id: string;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    variant_name: string | null;
    exercise_order: number;
    default_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
  }>(
    `SELECT we.id::text, we.exercise_id::text, e.canonical_name AS exercise_name,
            we.variant_id::text, v.name AS variant_name, we.exercise_order,
            te.default_sets, te.target_reps_min, te.target_reps_max
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     LEFT JOIN workout_template_exercises te
       ON te.template_id = $2::uuid AND te.position = we.exercise_order
     WHERE we.workout_id = $1::uuid
     ORDER BY we.exercise_order`,
    [workoutId, head.template_id],
  );

  const exercises = [];
  for (const b of blocks) {
    const { rows: sets } = await client.query<{
      id: string;
      set_number: number;
      weight_logged: string | null;
      reps: string | null;
      weight_unit: string;
      weight_kind: string;
    }>(
      `SELECT id::text, set_number, weight_logged::text, reps::text,
              weight_unit::text, weight_kind::text
       FROM workout_sets
       WHERE workout_exercise_id = $1::uuid AND segment_index = 1
       ORDER BY set_number`,
      [b.id],
    );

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
      order: b.exercise_order,
      defaultSets: b.default_sets,
      targetRepsMin: b.target_reps_min,
      targetRepsMax: b.target_reps_max,
      sets: sets.map((s) => ({
        id: s.id,
        setNumber: s.set_number,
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
    exercises,
  };
}
