import type pg from "pg";
import { normalizeAlias } from "../import/normalize";
import { muscleGroupFromExerciseName } from "./muscleGroups";

export type CreatedExercise = {
  id: string;
  name: string;
  uses: number;
  searchText: string;
  created: boolean;
};

function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

/** Find an existing movement, or save a new one the user typed. */
export async function createUserExercise(
  client: pg.PoolClient,
  userId: string,
  rawName: string,
): Promise<CreatedExercise> {
  const name = cleanName(rawName);
  if (name.length < 2) throw new Error("Type a movement name");
  if (name.length > 80) throw new Error("Keep the movement name under 80 characters");

  const key = normalizeAlias(name);

  const { rows: exact } = await client.query<{ id: string; canonical_name: string; archived_at: string | null }>(
    `SELECT id::text, canonical_name, archived_at::text
     FROM exercises
     WHERE user_id = $1::uuid AND lower(canonical_name) = lower($2)
     ORDER BY archived_at NULLS FIRST
     LIMIT 1`,
    [userId, name],
  );
  if (exact[0]) {
    if (exact[0].archived_at) {
      await client.query(
        `UPDATE exercises SET archived_at = NULL, updated_at = now() WHERE id = $1::uuid`,
        [exact[0].id],
      );
    }
    return { id: exact[0].id, name: exact[0].canonical_name, uses: 0, searchText: "", created: false };
  }

  const { rows: aliasHit } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT e.id::text, e.canonical_name
     FROM exercise_aliases a
     JOIN exercises e ON e.id = a.exercise_id
     WHERE a.user_id = $1::uuid
       AND a.normalized_alias = $2
       AND e.archived_at IS NULL
     LIMIT 1`,
    [userId, key],
  );
  if (aliasHit[0]) {
    return {
      id: aliasHit[0].id,
      name: aliasHit[0].canonical_name,
      uses: 0,
      searchText: name,
      created: false,
    };
  }

  const { rows: active } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL`,
    [userId],
  );
  const soft = active.find((row) => normalizeAlias(row.canonical_name) === key);
  if (soft) {
    return { id: soft.id, name: soft.canonical_name, uses: 0, searchText: "", created: false };
  }

  const muscle = muscleGroupFromExerciseName(name);
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO exercises (
       user_id, canonical_name, primary_muscle_group, equipment_type, category, source
     ) VALUES (
       $1::uuid, $2, $3::muscle_group, 'unknown', 'other', 'user'
     )
     RETURNING id::text`,
    [userId, name, muscle],
  );
  const id = inserted.rows[0]!.id;

  await client.query(
    `INSERT INTO exercise_aliases (
       user_id, exercise_id, alias_text, normalized_alias, source, approved_at
     ) VALUES ($1::uuid, $2::uuid, $3, $4, 'user', now())
     ON CONFLICT (user_id, normalized_alias) DO NOTHING`,
    [userId, id, name, key],
  );

  return { id, name, uses: 0, searchText: name, created: true };
}
