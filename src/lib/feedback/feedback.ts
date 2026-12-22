import type pg from "pg";

export const DIFFICULTIES = [
  "easy",
  "moderate",
  "hard",
  "extremely_difficult",
  "failed_prescribed_reps",
] as const;
export const PAIN_LEVELS = ["none", "minor_discomfort", "significant_pain"] as const;

export type FeedbackDifficulty = (typeof DIFFICULTIES)[number];
export type PainLevel = (typeof PAIN_LEVELS)[number];

export interface WorkoutFeedbackInput {
  difficulty?: FeedbackDifficulty | null;
  sessionRpe?: number | null;
  fatigue?: number | null;
  painLevel?: PainLevel | null;
  notes?: string | null;
  exercises?: {
    workoutExerciseId: string;
    difficulty?: FeedbackDifficulty | null;
    notes?: string | null;
  }[];
}

export interface FeedbackExerciseRow {
  workoutExerciseId: string;
  exerciseName: string;
  variantName: string | null;
  setCount: number;
  difficulty: FeedbackDifficulty | null;
  notes: string | null;
}

export interface WorkoutFeedbackView {
  workoutId: string;
  title: string | null;
  performedOn: string;
  difficulty: FeedbackDifficulty | null;
  sessionRpe: number | null;
  fatigue: number | null;
  painLevel: PainLevel | null;
  notes: string | null;
  exercises: FeedbackExerciseRow[];
}

function optionalDifficulty(value: unknown): FeedbackDifficulty | null {
  return typeof value === "string" && (DIFFICULTIES as readonly string[]).includes(value)
    ? (value as FeedbackDifficulty)
    : null;
}

function optionalPain(value: unknown): PainLevel | null {
  return typeof value === "string" && (PAIN_LEVELS as readonly string[]).includes(value)
    ? (value as PainLevel)
    : null;
}

export async function loadWorkoutFeedback(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
): Promise<WorkoutFeedbackView | null> {
  const { rows: heads } = await client.query<{
    id: string;
    title_raw: string | null;
    performed_on: string;
    status: string;
  }>(
    `SELECT id::text, title_raw, performed_on::text, status::text
     FROM workouts WHERE id = $1::uuid AND user_id = $2::uuid`,
    [workoutId, userId],
  );
  const head = heads[0];
  if (!head || ["planned", "in_progress", "skipped"].includes(head.status)) return null;

  const { rows: feedback } = await client.query<{
    difficulty: FeedbackDifficulty | null;
    session_rpe: string | null;
    fatigue: number | null;
    pain_level: PainLevel | null;
    notes: string | null;
  }>(
    `SELECT difficulty::text, session_rpe::text, fatigue, pain_level::text, notes
     FROM workout_feedback WHERE workout_id = $1::uuid AND user_id = $2::uuid`,
    [workoutId, userId],
  );

  const { rows: exercises } = await client.query<{
    id: string;
    exercise_name: string;
    variant_name: string | null;
    set_count: string;
    difficulty: FeedbackDifficulty | null;
    notes: string | null;
  }>(
    `SELECT we.id::text, e.canonical_name AS exercise_name, v.name AS variant_name,
            count(ws.id)::text AS set_count, ef.difficulty::text, ef.notes
     FROM workout_exercises we
     JOIN exercises e ON e.id = we.exercise_id
     LEFT JOIN exercise_variants v ON v.id = we.variant_id
     LEFT JOIN workout_sets ws ON ws.workout_exercise_id = we.id
     LEFT JOIN exercise_feedback ef ON ef.workout_exercise_id = we.id
     WHERE we.workout_id = $1::uuid AND we.skipped_at IS NULL
     GROUP BY we.id, e.canonical_name, v.name, ef.difficulty, ef.notes
     HAVING count(ws.id) > 0
     ORDER BY we.exercise_order`,
    [workoutId],
  );

  const saved = feedback[0];
  return {
    workoutId: head.id,
    title: head.title_raw,
    performedOn: head.performed_on,
    difficulty: saved?.difficulty ?? null,
    sessionRpe: saved?.session_rpe != null ? Number(saved.session_rpe) : null,
    fatigue: saved?.fatigue ?? null,
    painLevel: saved?.pain_level ?? null,
    notes: saved?.notes ?? null,
    exercises: exercises.map((ex) => ({
      workoutExerciseId: ex.id,
      exerciseName: ex.exercise_name,
      variantName: ex.variant_name,
      setCount: Number(ex.set_count),
      difficulty: ex.difficulty,
      notes: ex.notes,
    })),
  };
}

export async function saveWorkoutFeedback(
  client: pg.PoolClient,
  userId: string,
  workoutId: string,
  input: WorkoutFeedbackInput,
): Promise<WorkoutFeedbackView> {
  const view = await loadWorkoutFeedback(client, userId, workoutId);
  if (!view) throw new Error("Publish the workout before adding feedback");

  const rpe = input.sessionRpe == null || input.sessionRpe === ("" as unknown) ? null : Number(input.sessionRpe);
  if (rpe != null && !(rpe >= 1 && rpe <= 10)) throw new Error("Session effort should be from 1 to 10");
  const fatigue = input.fatigue == null ? null : Number(input.fatigue);
  if (fatigue != null && !(fatigue >= 1 && fatigue <= 5)) throw new Error("Fatigue should be from 1 to 5");

  await client.query(
    `INSERT INTO workout_feedback (
       user_id, workout_id, difficulty, session_rpe, fatigue, pain_level, notes
     ) VALUES ($1::uuid, $2::uuid, $3::feedback_difficulty, $4, $5, $6::pain_level, $7)
     ON CONFLICT (workout_id) DO UPDATE
       SET difficulty = EXCLUDED.difficulty,
           session_rpe = EXCLUDED.session_rpe,
           fatigue = EXCLUDED.fatigue,
           pain_level = EXCLUDED.pain_level,
           notes = EXCLUDED.notes,
           updated_at = now()`,
    [
      userId,
      workoutId,
      optionalDifficulty(input.difficulty),
      rpe,
      fatigue,
      optionalPain(input.painLevel),
      input.notes?.trim() || null,
    ],
  );

  const allowed = new Set(view.exercises.map((ex) => ex.workoutExerciseId));
  for (const exercise of input.exercises ?? []) {
    if (!allowed.has(exercise.workoutExerciseId)) continue;
    const difficulty = optionalDifficulty(exercise.difficulty);
    const notes = exercise.notes?.trim() || null;
    if (!difficulty && !notes) {
      await client.query(`DELETE FROM exercise_feedback WHERE workout_exercise_id = $1::uuid AND user_id = $2::uuid`, [
        exercise.workoutExerciseId,
        userId,
      ]);
      continue;
    }
    await client.query(
      `INSERT INTO exercise_feedback (user_id, workout_exercise_id, difficulty, notes)
       VALUES ($1::uuid, $2::uuid, $3::feedback_difficulty, $4)
       ON CONFLICT (workout_exercise_id) DO UPDATE
         SET difficulty = EXCLUDED.difficulty, notes = EXCLUDED.notes, updated_at = now()`,
      [userId, exercise.workoutExerciseId, difficulty, notes],
    );
  }

  const saved = await loadWorkoutFeedback(client, userId, workoutId);
  if (!saved) throw new Error("Couldn’t save feedback");
  return saved;
}
