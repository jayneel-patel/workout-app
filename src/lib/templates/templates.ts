import type pg from "pg";

export interface TemplateExerciseInput {
  exerciseId: string;
  variantId?: string | null;
  defaultSets?: number | null;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
  restSeconds?: number | null;
  notes?: string | null;
}

export interface CreateTemplateInput {
  name: string;
  muscleGroups?: string[];
  notes?: string | null;
  exercises: TemplateExerciseInput[];
}

export interface TemplateExerciseRow {
  id: string;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  position: number;
  defaultSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  restSeconds: number | null;
  notes: string | null;
}

export interface TemplateRow {
  id: string;
  name: string;
  muscleGroups: string[];
  notes: string | null;
  exerciseCount: number;
  createdAt: string;
}

export interface TemplateDetail extends TemplateRow {
  exercises: TemplateExerciseRow[];
}

export async function listTemplates(client: pg.PoolClient, userId: string): Promise<TemplateRow[]> {
  const { rows } = await client.query<{
    id: string;
    name: string;
    muscle_groups: string[];
    notes: string | null;
    exercise_count: string;
    created_at: string;
  }>(
    `SELECT t.id::text, t.name, t.muscle_groups::text[] AS muscle_groups, t.notes,
            count(te.id)::text AS exercise_count, t.created_at::text
     FROM workout_templates t
     LEFT JOIN workout_template_exercises te ON te.template_id = t.id
     WHERE t.user_id = $1::uuid AND t.archived_at IS NULL
     GROUP BY t.id
     ORDER BY lower(t.name)`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    muscleGroups: r.muscle_groups ?? [],
    notes: r.notes,
    exerciseCount: Number(r.exercise_count),
    createdAt: r.created_at,
  }));
}

export async function getTemplate(
  client: pg.PoolClient,
  userId: string,
  templateId: string,
): Promise<TemplateDetail | null> {
  const { rows } = await client.query<{
    id: string;
    name: string;
    muscle_groups: string[];
    notes: string | null;
    created_at: string;
  }>(
    `SELECT id::text, name, muscle_groups::text[] AS muscle_groups, notes, created_at::text
     FROM workout_templates
     WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [templateId, userId],
  );
  const head = rows[0];
  if (!head) return null;

  const { rows: exercises } = await client.query<{
    id: string;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    variant_name: string | null;
    position: number;
    default_sets: number | null;
    target_reps_min: number | null;
    target_reps_max: number | null;
    rest_seconds: number | null;
    notes: string | null;
  }>(
    `SELECT te.id::text, te.exercise_id::text, e.canonical_name AS exercise_name,
            te.variant_id::text, v.name AS variant_name,
            te.position, te.default_sets, te.target_reps_min, te.target_reps_max,
            te.rest_seconds, te.notes
     FROM workout_template_exercises te
     JOIN exercises e ON e.id = te.exercise_id
     LEFT JOIN exercise_variants v ON v.id = te.variant_id
     WHERE te.template_id = $1::uuid
     ORDER BY te.position`,
    [templateId],
  );

  return {
    id: head.id,
    name: head.name,
    muscleGroups: head.muscle_groups ?? [],
    notes: head.notes,
    exerciseCount: exercises.length,
    createdAt: head.created_at,
    exercises: exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exercise_id,
      exerciseName: e.exercise_name,
      variantId: e.variant_id,
      variantName: e.variant_name,
      position: e.position,
      defaultSets: e.default_sets,
      targetRepsMin: e.target_reps_min,
      targetRepsMax: e.target_reps_max,
      restSeconds: e.rest_seconds,
      notes: e.notes,
    })),
  };
}

export async function createTemplate(
  client: pg.PoolClient,
  userId: string,
  input: CreateTemplateInput,
): Promise<TemplateDetail> {
  const name = input.name.trim();
  if (!name) throw new Error("Template name is required");
  if (!input.exercises.length) throw new Error("At least one exercise is required");

  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO workout_templates (user_id, name, muscle_groups, notes)
     VALUES ($1::uuid, $2, $3::muscle_group[], $4)
     RETURNING id::text`,
    [userId, name, input.muscleGroups ?? [], input.notes ?? null],
  );
  const templateId = rows[0]!.id;

  for (let i = 0; i < input.exercises.length; i++) {
    const block = input.exercises[i]!;
    await client.query(
      `INSERT INTO workout_template_exercises (
         template_id, exercise_id, variant_id, position,
         default_sets, target_reps_min, target_reps_max, rest_seconds, notes
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4::smallint,
         $5::smallint, $6::smallint, $7::smallint, $8, $9
       )`,
      [
        templateId,
        block.exerciseId,
        block.variantId ?? null,
        i + 1,
        block.defaultSets ?? null,
        block.targetRepsMin ?? null,
        block.targetRepsMax ?? null,
        block.restSeconds ?? null,
        block.notes ?? null,
      ],
    );
  }

  const detail = await getTemplate(client, userId, templateId);
  if (!detail) throw new Error("Failed to load created template");
  return detail;
}

export async function archiveTemplate(
  client: pg.PoolClient,
  userId: string,
  templateId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE workout_templates
     SET archived_at = now(), updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [templateId, userId],
  );
  return (rowCount ?? 0) > 0;
}

/** Replace template metadata + exercise list (full replace of positions). */
export async function updateTemplate(
  client: pg.PoolClient,
  userId: string,
  templateId: string,
  input: CreateTemplateInput,
): Promise<TemplateDetail> {
  const name = input.name.trim();
  if (!name) throw new Error("Template name is required");
  if (!input.exercises.length) throw new Error("At least one exercise is required");

  const { rowCount } = await client.query(
    `UPDATE workout_templates
     SET name = $3,
         muscle_groups = $4::muscle_group[],
         notes = $5,
         updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [templateId, userId, name, input.muscleGroups ?? [], input.notes ?? null],
  );
  if (!rowCount) throw new Error("Template not found");

  await client.query(`DELETE FROM workout_template_exercises WHERE template_id = $1::uuid`, [
    templateId,
  ]);

  for (let i = 0; i < input.exercises.length; i++) {
    const block = input.exercises[i]!;
    await client.query(
      `INSERT INTO workout_template_exercises (
         template_id, exercise_id, variant_id, position,
         default_sets, target_reps_min, target_reps_max, rest_seconds, notes
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4::smallint,
         $5::smallint, $6::smallint, $7::smallint, $8, $9
       )`,
      [
        templateId,
        block.exerciseId,
        block.variantId ?? null,
        i + 1,
        block.defaultSets ?? null,
        block.targetRepsMin ?? null,
        block.targetRepsMax ?? null,
        block.restSeconds ?? null,
        block.notes ?? null,
      ],
    );
  }

  const detail = await getTemplate(client, userId, templateId);
  if (!detail) throw new Error("Failed to load updated template");
  return detail;
}
