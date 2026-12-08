/**
 * Merge exercise catalog rows for one user.
 * Keeps `keepId`; retargets workout_exercises + aliases; archives losers.
 * Never deletes historical workout_sets.
 */
import type pg from "pg";

export interface MergeResult {
  keepId: string;
  mergedIds: string[];
  workoutExercisesMoved: number;
  aliasesMoved: number;
}

export async function mergeExercises(
  client: pg.PoolClient,
  userId: string,
  keepId: string,
  mergeIds: string[],
  reason: string,
): Promise<MergeResult> {
  const losers = [...new Set(mergeIds.filter((id) => id !== keepId))];
  if (!losers.length) throw new Error("No exercises to merge into keepId");
  if (!reason.trim()) throw new Error("Merge reason required");

  const { rows: owned } = await client.query<{ id: string }>(
    `SELECT id::text FROM exercises
     WHERE user_id = $1::uuid AND id = ANY($2::uuid[]) AND archived_at IS NULL`,
    [userId, [keepId, ...losers]],
  );
  const ownedSet = new Set(owned.map((r) => r.id));
  if (!ownedSet.has(keepId)) throw new Error(`keepId ${keepId} not found for user`);
  for (const id of losers) {
    if (!ownedSet.has(id)) throw new Error(`merge id ${id} not found for user`);
  }

  let workoutExercisesMoved = 0;
  let aliasesMoved = 0;

  for (const loser of losers) {
    const moved = await client.query(
      `UPDATE workout_exercises SET exercise_id = $1::uuid, updated_at = now()
       WHERE exercise_id = $2::uuid`,
      [keepId, loser],
    );
    workoutExercisesMoved += moved.rowCount ?? 0;

    // Move aliases; drop if normalized key already points at keep.
    const { rows: aliases } = await client.query<{ id: string; normalized_alias: string }>(
      `SELECT id::text, normalized_alias FROM exercise_aliases WHERE exercise_id = $1::uuid`,
      [loser],
    );
    for (const a of aliases) {
      const conflict = await client.query(
        `SELECT 1 FROM exercise_aliases WHERE user_id = $1::uuid AND normalized_alias = $2 AND id <> $3::uuid`,
        [userId, a.normalized_alias, a.id],
      );
      if (conflict.rowCount) {
        await client.query(`DELETE FROM exercise_aliases WHERE id = $1::uuid`, [a.id]);
      } else {
        await client.query(
          `UPDATE exercise_aliases SET exercise_id = $1::uuid, updated_at = now() WHERE id = $2::uuid`,
          [keepId, a.id],
        );
        aliasesMoved += 1;
      }
    }

    // Point variants at keep; fold name collisions into the survivor variant
    const { rows: loserVars } = await client.query<{ id: string; name: string }>(
      `SELECT id::text, name FROM exercise_variants WHERE exercise_id = $1::uuid`,
      [loser],
    );
    for (const v of loserVars) {
      const { rows: hit } = await client.query<{ id: string }>(
        `SELECT id::text FROM exercise_variants WHERE exercise_id = $1::uuid AND name = $2`,
        [keepId, v.name],
      );
      if (hit[0]) {
        await client.query(`UPDATE workout_exercises SET variant_id = $1::uuid WHERE variant_id = $2::uuid`, [
          hit[0].id,
          v.id,
        ]);
        await client.query(
          `UPDATE progress_milestones SET variant_id = $1::uuid WHERE variant_id = $2::uuid`,
          [hit[0].id, v.id],
        );
        await client.query(`DELETE FROM exercise_variants WHERE id = $1::uuid`, [v.id]);
      } else {
        await client.query(
          `UPDATE exercise_variants SET exercise_id = $1::uuid, updated_at = now() WHERE id = $2::uuid`,
          [keepId, v.id],
        );
      }
    }

    await client.query(
      `UPDATE progress_milestones SET exercise_id = $1::uuid, updated_at = now() WHERE exercise_id = $2::uuid`,
      [keepId, loser],
    );

    await client.query(
      `UPDATE exercises SET archived_at = now(), updated_at = now() WHERE id = $1::uuid`,
      [loser],
    );

    await client.query(
      `INSERT INTO data_revisions (
         user_id, entity_table, entity_id, field, old_value, new_value, reason, changed_by
       ) VALUES (
         $1::uuid, 'exercises', $2::uuid, 'merged_into',
         $3::jsonb, $4::jsonb, $5, $1::uuid
       )`,
      [userId, loser, JSON.stringify({ exercise_id: loser }), JSON.stringify({ exercise_id: keepId }), reason],
    );
  }

  return { keepId, mergedIds: losers, workoutExercisesMoved, aliasesMoved };
}
