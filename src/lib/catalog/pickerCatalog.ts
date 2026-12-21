import type pg from "pg";

export type PickerExercise = {
  id: string;
  name: string;
  uses: number;
  searchText: string;
};

/** Full movement list for searchable pickers, including aliases as extra search text. */
export async function listPickerExercises(
  client: pg.PoolClient,
  userId: string,
): Promise<PickerExercise[]> {
  const { rows } = await client.query<{
    id: string;
    name: string;
    uses: string;
    aliases: string | null;
  }>(
    `SELECT e.id::text,
            e.canonical_name AS name,
            count(DISTINCT we.id)::text AS uses,
            string_agg(DISTINCT a.alias_text, ' ') AS aliases
     FROM exercises e
     LEFT JOIN workout_exercises we ON we.exercise_id = e.id
     LEFT JOIN exercise_aliases a ON a.exercise_id = e.id
     WHERE e.user_id = $1::uuid AND e.archived_at IS NULL
     GROUP BY e.id, e.canonical_name
     ORDER BY count(DISTINCT we.id) DESC, lower(e.canonical_name)`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    uses: Number(row.uses),
    searchText: row.aliases ?? "",
  }));
}

export async function listPickerAttachments(client: pg.PoolClient, userId: string): Promise<string[]> {
  const { rows } = await client.query<{ attachment: string }>(
    `SELECT DISTINCT attachment
     FROM exercise_variants
     WHERE user_id = $1::uuid
       AND attachment IS NOT NULL
       AND btrim(attachment) <> ''
     ORDER BY attachment`,
    [userId],
  );
  return rows.map((row) => row.attachment);
}
