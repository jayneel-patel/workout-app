import type pg from "pg";

/** Canonical gym names + historical spellings from notes. */
export const GYM_SEED: { name: string; variants: string[] }[] = [
  { name: "Home Gym", variants: ["Home Gym", "(Home Gym)", "(HOME GYM)", "HOME GYM", "home gym"] },
  { name: "School Gym", variants: ["School Gym", "(School Gym)", "school gym"] },
  { name: "New Gym", variants: ["New Gym", "(New Gym)"] },
  { name: "Mark Gym Philly", variants: ["Mark Gym Philly", "Mark Gym"] },
  { name: "Drexel", variants: ["Drexel", "Drexel Gym"] },
];

export function normalizeLocationKey(raw: string): string {
  return raw
    .trim()
    .replace(/^\(+|\)+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function resolveGymName(raw: string): string | null {
  const key = normalizeLocationKey(raw);
  if (!key) return null;
  for (const g of GYM_SEED) {
    if (g.variants.some((v) => normalizeLocationKey(v) === key)) return g.name;
    if (normalizeLocationKey(g.name) === key) return g.name;
  }
  // Unknown explicit location — still create a gym under cleaned title case
  const cleaned = raw.trim().replace(/^\(+|\)+$/g, "").replace(/\s+/g, " ");
  return cleaned || null;
}

export async function upsertGyms(client: pg.PoolClient, userId: string): Promise<Map<string, string>> {
  const idByName = new Map<string, string>();
  for (const g of GYM_SEED) {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO gyms (user_id, name, location_text_variants)
       VALUES ($1::uuid, $2, $3::text[])
       ON CONFLICT (user_id, name) DO UPDATE
         SET location_text_variants = (
           SELECT array_agg(DISTINCT x) FROM unnest(gyms.location_text_variants || EXCLUDED.location_text_variants) AS x
         ),
         updated_at = now()
       RETURNING id::text`,
      [userId, g.name, g.variants],
    );
    idByName.set(g.name, rows[0]!.id);
  }
  return idByName;
}

/** Assign workouts.gym_id from location_raw using approved mappings (+ create unknown gyms). */
export async function assignWorkoutGyms(
  client: pg.PoolClient,
  userId: string,
): Promise<{ assigned: number; gyms: number }> {
  const known = await upsertGyms(client, userId);

  const { rows: workouts } = await client.query<{ id: string; location_raw: string[] | null }>(
    `SELECT id::text, location_raw FROM workouts
     WHERE user_id = $1::uuid AND location_raw IS NOT NULL AND cardinality(location_raw) > 0`,
    [userId],
  );

  let assigned = 0;
  for (const w of workouts) {
    const raws = w.location_raw ?? [];
    let gymId: string | null = null;
    for (const raw of raws) {
      const name = resolveGymName(raw);
      if (!name) continue;
      if (known.has(name)) {
        gymId = known.get(name)!;
        break;
      }
      const ins = await client.query<{ id: string }>(
        `INSERT INTO gyms (user_id, name, location_text_variants)
         VALUES ($1::uuid, $2, ARRAY[$3]::text[])
         ON CONFLICT (user_id, name) DO UPDATE SET updated_at = now()
         RETURNING id::text`,
        [userId, name, raw],
      );
      gymId = ins.rows[0]!.id;
      known.set(name, gymId);
      break;
    }
    if (!gymId) continue;
    await client.query(`UPDATE workouts SET gym_id = $1::uuid, updated_at = now() WHERE id = $2::uuid`, [
      gymId,
      w.id,
    ]);
    assigned += 1;
  }

  return { assigned, gyms: known.size };
}
