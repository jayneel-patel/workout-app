import type pg from "pg";
import { decomposeExerciseName } from "../exercises/decompose";
import { mergeExercises } from "../exercises/mergeExercises";
import { normalizeAlias } from "../import/normalize";
import { muscleGroupFromExerciseName } from "./muscleGroups";
import { applyVariantsFromImports } from "./variants";

export interface RegroupResult {
  groups: number;
  merges: number;
  renamed: number;
  reassigned: number;
  created: number;
  archivedEmpty: number;
  variantsLinked: number;
  bases: { baseName: string; members: number; keep: string }[];
}

/**
 * Rebuild the catalog from workout labels:
 * - Technique-distinct movements stay separate exercises (Hammer Curl ≠ Curl)
 * - Equipment / angle / attachment live on variants for filtering
 * - Reassigns each workout_exercise from original_label → base movement
 */
export async function regroupExercisesByBase(
  client: pg.PoolClient,
  userId: string,
): Promise<RegroupResult> {
  const exerciseByNorm = new Map<string, string>();
  const { rows: existing } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL`,
    [userId],
  );
  for (const e of existing) {
    exerciseByNorm.set(normalizeAlias(e.canonical_name), e.id);
  }

  let created = 0;
  let reassigned = 0;

  async function ensureBase(baseName: string): Promise<string> {
    const key = normalizeAlias(baseName);
    const hit = exerciseByNorm.get(key);
    if (hit) return hit;

    // Prefer reclaiming an archived row with this name
    const { rows: archived } = await client.query<{ id: string }>(
      `SELECT id::text FROM exercises
       WHERE user_id = $1::uuid AND archived_at IS NOT NULL
         AND lower(canonical_name) = lower($2)
       LIMIT 1`,
      [userId, baseName],
    );
    if (archived[0]) {
      await client.query(
        `UPDATE exercises SET archived_at = NULL, canonical_name = $1, updated_at = now()
         WHERE id = $2::uuid`,
        [baseName, archived[0].id],
      );
      exerciseByNorm.set(key, archived[0].id);
      return archived[0].id;
    }

    const muscle = muscleGroupFromExerciseName(baseName);
    const ins = await client.query<{ id: string }>(
      `INSERT INTO exercises (
         user_id, canonical_name, primary_muscle_group, equipment_type, category, source
       ) VALUES (
         $1::uuid, $2, $3::muscle_group, 'unknown', 'other', 'import'
       )
       RETURNING id::text`,
      [userId, baseName, muscle],
    );
    created += 1;
    exerciseByNorm.set(key, ins.rows[0]!.id);
    return ins.rows[0]!.id;
  }

  // Reassign every block from original_label (fallback: current exercise name)
  const { rows: blocks } = await client.query<{
    id: string;
    exercise_id: string;
    original_label: string;
    parent_name: string;
  }>(
    `SELECT we.id::text, we.exercise_id::text, we.original_label, e.canonical_name AS parent_name
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     JOIN exercises e ON e.id = we.exercise_id
     WHERE w.user_id = $1::uuid`,
    [userId],
  );

  for (const block of blocks) {
    const source = block.original_label?.trim() || block.parent_name;
    const baseName = decomposeExerciseName(source).baseName;
    const targetId = await ensureBase(baseName);
    if (targetId !== block.exercise_id) {
      await client.query(
        `UPDATE workout_exercises
         SET exercise_id = $1::uuid, variant_id = NULL, updated_at = now()
         WHERE id = $2::uuid`,
        [targetId, block.id],
      );
      reassigned += 1;
    }
  }

  // Merge any duplicate active exercises that share the same base spelling
  const { rows: exercises } = await client.query<{
    id: string;
    canonical_name: string;
    uses: string;
  }>(
    `SELECT e.id::text, e.canonical_name, count(we.id)::text AS uses
     FROM exercises e
     LEFT JOIN workout_exercises we ON we.exercise_id = e.id
     WHERE e.user_id = $1::uuid AND e.archived_at IS NULL
     GROUP BY e.id, e.canonical_name
     ORDER BY count(we.id) DESC`,
    [userId],
  );

  type Member = { id: string; canonicalName: string; uses: number; baseName: string };
  const groups = new Map<string, Member[]>();

  for (const e of exercises) {
    const d = decomposeExerciseName(e.canonical_name);
    const key = normalizeAlias(d.baseName);
    const list = groups.get(key) ?? [];
    list.push({
      id: e.id,
      canonicalName: e.canonical_name,
      uses: Number(e.uses),
      baseName: d.baseName,
    });
    groups.set(key, list);
  }

  let merges = 0;
  let renamed = 0;
  const summary: RegroupResult["bases"] = [];

  for (const [, members] of groups) {
    if (!members.length) continue;
    const baseName = members.sort((a, b) => b.uses - a.uses)[0]!.baseName;

    const exact = members.find((m) => m.canonicalName === baseName);
    const keep =
      exact ??
      [...members].sort(
        (a, b) => b.uses - a.uses || a.canonicalName.length - b.canonicalName.length,
      )[0]!;

    const losers = members.filter((m) => m.id !== keep.id).map((m) => m.id);
    if (losers.length) {
      await prepareVariantMoves(client, keep.id, losers);
      await mergeExercises(
        client,
        userId,
        keep.id,
        losers,
        `Regroup into "${baseName}" (technique kept separate; equipment on variants)`,
      );
      merges += 1;
    }

    const { rows: current } = await client.query<{ canonical_name: string }>(
      `SELECT canonical_name FROM exercises WHERE id = $1::uuid`,
      [keep.id],
    );
    if (current[0] && current[0].canonical_name !== baseName) {
      await client.query(
        `UPDATE exercises
         SET canonical_name = canonical_name || ' (archived-' || left(id::text, 8) || ')',
             updated_at = now()
         WHERE user_id = $1::uuid
           AND id <> $2::uuid
           AND archived_at IS NULL
           AND lower(canonical_name) = lower($3)`,
        [userId, keep.id, baseName],
      );
      await client.query(
        `UPDATE exercises SET canonical_name = $1, updated_at = now() WHERE id = $2::uuid`,
        [baseName, keep.id],
      );
      renamed += 1;
    }

    summary.push({ baseName, members: members.length, keep: keep.id });
  }

  // Archive active exercises with no remaining blocks (detach unused variants first)
  await client.query(
    `DELETE FROM exercise_variants v
     WHERE v.user_id = $1::uuid
       AND NOT EXISTS (SELECT 1 FROM workout_exercises we WHERE we.variant_id = v.id)
       AND NOT EXISTS (SELECT 1 FROM progress_milestones pm WHERE pm.variant_id = v.id)
       AND NOT EXISTS (
         SELECT 1 FROM workout_exercises we2 WHERE we2.exercise_id = v.exercise_id
       )`,
    [userId],
  );
  const { rowCount: archivedEmpty } = await client.query(
    `UPDATE exercises e
     SET archived_at = now(),
         canonical_name = CASE
           WHEN EXISTS (
             SELECT 1 FROM exercises x
             WHERE x.user_id = e.user_id AND x.id <> e.id AND x.archived_at IS NOT NULL
               AND lower(x.canonical_name) = lower(e.canonical_name)
           ) THEN e.canonical_name || ' (empty-' || left(e.id::text, 8) || ')'
           ELSE e.canonical_name
         END,
         updated_at = now()
     WHERE e.user_id = $1::uuid
       AND e.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM workout_exercises we WHERE we.exercise_id = e.id)`,
    [userId],
  );

  const linked = await applyVariantsFromImports(client, userId);

  // Prune unused variants
  await client.query(
    `DELETE FROM exercise_variants v
     WHERE v.user_id = $1::uuid
       AND NOT EXISTS (SELECT 1 FROM workout_exercises we WHERE we.variant_id = v.id)
       AND NOT EXISTS (SELECT 1 FROM progress_milestones pm WHERE pm.variant_id = v.id)`,
    [userId],
  );

  return {
    groups: groups.size,
    merges,
    renamed,
    reassigned,
    created,
    archivedEmpty: archivedEmpty ?? 0,
    variantsLinked: linked.workoutExercisesLinked,
    bases: summary.sort((a, b) => b.members - a.members).slice(0, 50),
  };
}

async function prepareVariantMoves(client: pg.PoolClient, keepId: string, losers: string[]) {
  for (const loser of losers) {
    const { rows: vars } = await client.query<{ id: string; name: string }>(
      `SELECT id::text, name FROM exercise_variants WHERE exercise_id = $1::uuid`,
      [loser],
    );
    for (const v of vars) {
      const { rows: existing } = await client.query<{ id: string }>(
        `SELECT id::text FROM exercise_variants WHERE exercise_id = $1::uuid AND name = $2`,
        [keepId, v.name],
      );
      if (existing[0]) {
        await client.query(
          `UPDATE workout_exercises SET variant_id = $1::uuid WHERE variant_id = $2::uuid`,
          [existing[0].id, v.id],
        );
        await client.query(
          `UPDATE progress_milestones SET variant_id = $1::uuid WHERE variant_id = $2::uuid`,
          [existing[0].id, v.id],
        );
        await client.query(`DELETE FROM exercise_variants WHERE id = $1::uuid`, [v.id]);
      }
    }
  }
}
