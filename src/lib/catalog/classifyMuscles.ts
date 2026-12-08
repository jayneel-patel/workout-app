import type pg from "pg";
import {
  muscleGroupsFromTitle,
  resolveExerciseMuscleGroup,
  type MuscleGroup,
} from "./muscleGroups";
import { ANALYTICS_FLOOR_DATE } from "../analytics/floor";

const MUSCLE_SET = new Set<string>([
  "chest",
  "upper_back",
  "lats",
  "traps",
  "lower_back",
  "front_delts",
  "side_delts",
  "rear_delts",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "quads",
  "hamstrings",
  "glutes",
  "calves",
  "cardio",
  "other",
  "unclassified",
]);

/** node-pg usually returns arrays; defend against stringy enum[] payloads. */
function asMuscleGroups(raw: unknown): MuscleGroup[] {
  if (Array.isArray(raw)) {
    return raw.filter((g): g is MuscleGroup => typeof g === "string" && MUSCLE_SET.has(g));
  }
  if (typeof raw === "string") {
    const inner = raw.replace(/^\{|\}$/g, "").trim();
    if (!inner) return [];
    return inner
      .split(",")
      .map((s) => s.trim().replace(/^"|"$/g, ""))
      .filter((g): g is MuscleGroup => MUSCLE_SET.has(g));
  }
  return [];
}

export async function classifyWorkoutTitles(
  client: pg.PoolClient,
  userId: string,
): Promise<{ updated: number }> {
  const { rows } = await client.query<{ id: string; title_raw: string | null }>(
    `SELECT id::text, title_raw FROM workouts WHERE user_id = $1::uuid`,
    [userId],
  );
  let updated = 0;
  for (const w of rows) {
    const groups = muscleGroupsFromTitle(w.title_raw);
    await client.query(
      `UPDATE workouts
       SET title_muscle_groups = $1::muscle_group[],
           updated_at = now()
       WHERE id = $2::uuid`,
      [groups.length ? groups : null, w.id],
    );
    updated += 1;
  }
  return { updated };
}

/**
 * Set exercise.primary_muscle_group from name heuristics + 2025+ workout title votes.
 */
export async function classifyExercisesFromWorkouts(
  client: pg.PoolClient,
  userId: string,
): Promise<{ updated: number; stillUnclassified: number }> {
  const { rows: exercises } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL`,
    [userId],
  );

  const { rows: votes } = await client.query<{
    exercise_id: string;
    title_muscle_groups: unknown;
  }>(
    `SELECT we.exercise_id::text, w.title_muscle_groups
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND w.performed_on >= $2::date
       AND w.title_muscle_groups IS NOT NULL
       AND cardinality(w.title_muscle_groups) > 0`,
    [userId, ANALYTICS_FLOOR_DATE],
  );

  const votesByExercise = new Map<string, MuscleGroup[]>();
  for (const v of votes) {
    const list = votesByExercise.get(v.exercise_id) ?? [];
    list.push(...asMuscleGroups(v.title_muscle_groups));
    votesByExercise.set(v.exercise_id, list);
  }

  let updated = 0;
  let stillUnclassified = 0;
  for (const ex of exercises) {
    const group = resolveExerciseMuscleGroup(ex.canonical_name, votesByExercise.get(ex.id) ?? []);
    if (group === "unclassified") stillUnclassified += 1;
    await client.query(
      `UPDATE exercises
       SET primary_muscle_group = $1::muscle_group,
           updated_at = now()
       WHERE id = $2::uuid
         AND primary_muscle_group IS DISTINCT FROM $1::muscle_group`,
      [group, ex.id],
    );
    updated += 1;
  }
  return { updated, stillUnclassified };
}

export async function classifyMuscles(
  client: pg.PoolClient,
  userId: string,
): Promise<{
  workouts: { updated: number };
  exercises: { updated: number; stillUnclassified: number };
}> {
  const workouts = await classifyWorkoutTitles(client, userId);
  const exercises = await classifyExercisesFromWorkouts(client, userId);
  return { workouts, exercises };
}
