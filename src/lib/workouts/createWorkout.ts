import type pg from "pg";
import type { SetupAttributes } from "../exercises/decompose";
import { resolveExerciseWithVariant } from "../catalog/ensureExercise";
import { workoutPath } from "./paths";

export interface ManualSetInput {
  weight?: number | null;
  reps?: number | null;
  weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
  weightKind?: "external" | "bodyweight" | "added" | "unknown";
  notes?: string;
}

export interface ManualExerciseInput {
  /** Display / logging label (also used to infer movement + setup when ids omitted) */
  label: string;
  exerciseId?: string;
  /** Pick an existing variant, or omit and pass setup / label to create/match one */
  variantId?: string;
  setup?: Partial<SetupAttributes>;
  notes?: string;
  sets?: ManualSetInput[];
}

export interface CreateManualWorkoutInput {
  performedOn: string; // YYYY-MM-DD
  title?: string;
  notes?: string;
  gymId?: string | null;
  exercises: ManualExerciseInput[];
}

export interface CreateManualWorkoutResult {
  workoutId: string;
  performedOn: string;
  sessionOrdinal: number;
  path: string;
  exercises: {
    workoutExerciseId: string;
    exerciseId: string;
    exerciseName: string;
    variantId: string;
    variantName: string;
    createdVariant: boolean;
  }[];
}

/**
 * Create a manual workout with exercises bound to catalog variants.
 * New setups (implement / angle / attachment / …) are upserted as variants
 * so future sessions can reuse them.
 */
export async function createManualWorkout(
  client: pg.PoolClient,
  userId: string,
  input: CreateManualWorkoutInput,
): Promise<CreateManualWorkoutResult> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.performedOn)) {
    throw new Error("performedOn must be YYYY-MM-DD");
  }
  if (!input.exercises.length) {
    throw new Error("At least one exercise is required");
  }

  const { rows: ordinalRows } = await client.query<{ next: string }>(
    `SELECT coalesce(max(session_ordinal), 0) + 1 AS next
     FROM workouts WHERE user_id = $1::uuid AND performed_on = $2::date`,
    [userId, input.performedOn],
  );
  const sessionOrdinal = Number(ordinalRows[0]!.next);

  const { rows: workoutRows } = await client.query<{ id: string }>(
    `INSERT INTO workouts (
       user_id, performed_on, session_ordinal, date_certainty, original_date_text,
       title_raw, gym_id, notes, status, source, review_state
     ) VALUES (
       $1::uuid, $2::date, $3, 'explicit_year', $2,
       $4, $5::uuid, $6, 'in_progress', 'manual', 'auto_accepted'
     )
     RETURNING id::text`,
    [
      userId,
      input.performedOn,
      sessionOrdinal,
      input.title ?? null,
      input.gymId ?? null,
      input.notes ?? null,
    ],
  );
  const workoutId = workoutRows[0]!.id;

  const outExercises: CreateManualWorkoutResult["exercises"] = [];

  for (let i = 0; i < input.exercises.length; i++) {
    const block = input.exercises[i]!;
    const resolved = await resolveExerciseWithVariant(client, userId, {
      label: block.label,
      exerciseId: block.exerciseId,
      variantId: block.variantId,
      setup: block.setup,
    });

    const { rows: weRows } = await client.query<{ id: string }>(
      `INSERT INTO workout_exercises (
         workout_id, exercise_id, variant_id, exercise_order, original_label,
         qualifiers, resolution, notes
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4, $5,
         '{}', 'user_created', $6
       )
       RETURNING id::text`,
      [workoutId, resolved.exerciseId, resolved.variantId, i + 1, block.label, block.notes ?? null],
    );
    const workoutExerciseId = weRows[0]!.id;

    const sets = block.sets ?? [];
    for (let s = 0; s < sets.length; s++) {
      const set = sets[s]!;
      const unit = set.weightUnit ?? "lb";
      const kind = set.weightKind ?? (set.weight == null ? "unknown" : "external");
      const raw = [
        set.weight != null ? `${set.weight}${unit === "lb" || unit === "kg" ? unit : ""}` : "",
        set.reps != null ? `x${set.reps}` : "",
      ]
        .join(" ")
        .trim() || "set";

      await client.query(
        `INSERT INTO workout_sets (
           workout_exercise_id, set_number, segment_index, segment_kind, set_type,
           weight_logged, weight_kind, weight_unit, weight_basis, reps,
           raw_set_text, raw_segment_text, source_line, raw_import_line_id
         ) VALUES (
           $1::uuid, $2::smallint, 1::smallint, 'main', 'working',
           $3, $4::weight_kind, $5::weight_unit, 'total', $6,
           $7, $7, $8::int, NULL
         )`,
        [workoutExerciseId, s + 1, set.weight ?? null, kind, unit, set.reps ?? null, raw, s + 1],
      );
    }

    outExercises.push({
      workoutExerciseId,
      exerciseId: resolved.exerciseId,
      exerciseName: resolved.exerciseName,
      variantId: resolved.variantId,
      variantName: resolved.variantName,
      createdVariant: resolved.createdVariant,
    });
  }

  return {
    workoutId,
    performedOn: input.performedOn,
    sessionOrdinal,
    path: workoutPath(input.performedOn, sessionOrdinal),
    exercises: outExercises,
  };
}
