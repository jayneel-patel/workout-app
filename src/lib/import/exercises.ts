import type pg from "pg";
import { muscleGroupFromExerciseName } from "../catalog/muscleGroups";
import { normalizeAlias } from "./normalize";

export interface ResolvedExercise {
  exerciseId: string;
  aliasId: string | null;
  resolution: "alias_exact" | "user_mapped" | "user_created";
  created: boolean;
}

/**
 * Resolve an exercise label for a user: existing alias → existing exercise by name → create both.
 * Scoped to `userId` so onboarded users never share catalog rows (except builtins with user_id NULL).
 */
export async function resolveOrCreateExercise(
  client: pg.PoolClient,
  userId: string,
  label: string,
  batchId: string,
  cache: Map<string, ResolvedExercise>,
): Promise<ResolvedExercise> {
  const normalized = normalizeAlias(label) || "unnamed exercise";
  const cached = cache.get(normalized);
  if (cached) return cached;

  const aliasHit = await client.query<{ exercise_id: string; id: string }>(
    `SELECT id::text, exercise_id::text
     FROM exercise_aliases
     WHERE user_id = $1::uuid AND normalized_alias = $2`,
    [userId, normalized],
  );
  if (aliasHit.rows[0]) {
    const resolved: ResolvedExercise = {
      exerciseId: aliasHit.rows[0].exercise_id,
      aliasId: aliasHit.rows[0].id,
      resolution: "alias_exact",
      created: false,
    };
    cache.set(normalized, resolved);
    return resolved;
  }

  const exerciseHit = await client.query<{ id: string }>(
    `SELECT id::text FROM exercises
     WHERE user_id = $1::uuid AND lower(canonical_name) = lower($2)
     LIMIT 1`,
    [userId, label.trim() || "Unnamed exercise"],
  );

  let exerciseId: string;
  let created = false;
  let resolution: ResolvedExercise["resolution"];

  if (exerciseHit.rows[0]) {
    exerciseId = exerciseHit.rows[0].id;
    resolution = "alias_exact";
  } else {
    const muscle = muscleGroupFromExerciseName(label.trim() || "Unnamed exercise");
    const ins = await client.query<{ id: string }>(
      `INSERT INTO exercises (
         user_id, canonical_name, primary_muscle_group, equipment_type, category, source
       ) VALUES (
         $1::uuid, $2, $3::muscle_group, 'unknown', 'other', 'import'
       )
       RETURNING id::text`,
      [userId, label.trim() || "Unnamed exercise", muscle],
    );
    exerciseId = ins.rows[0]!.id;
    created = true;
    resolution = "user_created";
  }

  const aliasIns = await client.query<{ id: string }>(
    `INSERT INTO exercise_aliases (
       user_id, exercise_id, alias_text, normalized_alias, source, approved_at, first_seen_batch_id
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4, 'user', now(), $5::uuid
     )
     ON CONFLICT (user_id, normalized_alias) DO UPDATE
       SET updated_at = now()
     RETURNING id::text`,
    [userId, exerciseId, label, normalized, batchId],
  );

  const resolved: ResolvedExercise = {
    exerciseId,
    aliasId: aliasIns.rows[0]!.id,
    resolution,
    created,
  };
  cache.set(normalized, resolved);
  return resolved;
}
