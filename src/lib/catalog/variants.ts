import type pg from "pg";

export interface VariantSpec {
  name: string;
  weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
  weightBasis?: "total" | "per_hand" | "per_side" | "added_to_bodyweight" | "bodyweight_only" | "assisted_offset" | "unresolved";
  comparabilityGroup?: string;
}

/** Normalize qualifier / embedded-name tags into stable variant names. */
export function normalizeVariantLabel(raw: string): string | null {
  const t = raw.trim().replace(/\s+/g, " ");
  if (!t) return null;
  const lower = t.toLowerCase();

  if (/^mag\s*wide$/i.test(t) || /^max grip wide$/i.test(t)) return "MAG Wide";
  if (/^mag\s*short$/i.test(t) || /^max grip short$/i.test(t)) return "MAG Short";
  if (/^mag\s*medium$/i.test(t)) return "MAG Medium";
  if (/^mag\s*long$/i.test(t) || /^mag\s*large$/i.test(t)) return "MAG Long";
  if (/^mag$/i.test(t)) return "MAG";
  if (/^#?\s*1$/i.test(t) || lower === "1") return "#1";
  if (/^#?\s*2$/i.test(t) || lower === "2") return "#2";
  if (/^new$/i.test(t)) return "New";
  if (/^default$/i.test(t)) return "Default";
  if (/^v\s*handle/i.test(t)) return "V Handle";
  if (/^v\s*bar$/i.test(t)) return "V Bar";
  if (/thick bar/i.test(t)) return "Thick Bar";
  if (/short bar/i.test(t)) return "Short Bar";
  if (/long\s*bar/i.test(t)) return "Long Bar";
  if (/^wider$/i.test(t)) return "Wider";
  if (/^short$/i.test(t)) return "Short";
  // Cable pin / width setups — keep verbatim but collapsed
  if (/\d+\s*[wh]\b/i.test(t)) return t.replace(/\s+/g, " ");
  if (/^other$/i.test(t)) return "Other";
  // Skip junk / non-equipment tags
  if (/cardio|finish|tot\b/i.test(t)) return null;
  return t;
}

export function variantSpecForLabel(label: string): VariantSpec | null {
  const name = normalizeVariantLabel(label);
  if (!name) return null;
  const stack = /\d+\s*[wh]\b/i.test(name) || /stop\s+\d/i.test(name);
  if (stack) {
    return { name, weightUnit: "stack_index", comparabilityGroup: "cable_stack_setup" };
  }
  if (/^MAG/i.test(name)) {
    return { name, weightUnit: "lb", comparabilityGroup: `mag:${name}` };
  }
  if (/^#\d/.test(name)) {
    return { name, comparabilityGroup: `station:${name}` };
  }
  return { name };
}

/** Pull MAG / # / Plate cues embedded in the exercise canonical name. */
export function embeddedVariantFromExerciseName(canonicalName: string): VariantSpec | null {
  const mMag = canonicalName.match(/\bMAG\s+(Wide|Short|Medium|Long|Large|XS)\b/i);
  if (mMag) return variantSpecForLabel(`MAG ${mMag[1]}`);
  const mHash = canonicalName.match(/\(#?(\d+)\)/);
  if (mHash) return variantSpecForLabel(`#${mHash[1]}`);
  if (/\bPlate\s+Machine\b/i.test(canonicalName) || /\bPlate-?loaded\b/i.test(canonicalName)) {
    return { name: "Plate-loaded", weightUnit: "lb", comparabilityGroup: "plate_machine" };
  }
  if (/\bSmith\b/i.test(canonicalName)) {
    return { name: "Smith", weightUnit: "lb", comparabilityGroup: "smith" };
  }
  return null;
}

export async function ensureVariant(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  spec: VariantSpec,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO exercise_variants (
       user_id, exercise_id, name, weight_unit, weight_basis, comparability_group
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4::weight_unit, $5::weight_basis, $6
     )
     ON CONFLICT (exercise_id, name) DO UPDATE
       SET weight_unit = COALESCE(EXCLUDED.weight_unit, exercise_variants.weight_unit),
           comparability_group = COALESCE(EXCLUDED.comparability_group, exercise_variants.comparability_group),
           updated_at = now()
     RETURNING id::text`,
    [
      userId,
      exerciseId,
      spec.name,
      spec.weightUnit ?? null,
      spec.weightBasis ?? null,
      spec.comparabilityGroup ?? null,
    ],
  );
  return rows[0]!.id;
}

export async function applyVariantsFromImports(
  client: pg.PoolClient,
  userId: string,
): Promise<{ variantsUpserted: number; workoutExercisesLinked: number }> {
  const { rows: exercises } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL`,
    [userId],
  );
  const exerciseNameById = new Map(exercises.map((e) => [e.id, e.canonical_name]));

  const variantIds = new Map<string, string>(); // `${exerciseId}::${variantName}` → id

  for (const ex of exercises) {
    const embedded = embeddedVariantFromExerciseName(ex.canonical_name);
    if (!embedded) continue;
    const id = await ensureVariant(client, userId, ex.id, embedded);
    variantIds.set(`${ex.id}::${embedded.name}`, id);
  }

  const { rows: blocks } = await client.query<{
    id: string;
    exercise_id: string;
    original_label: string;
    qualifiers: string[];
  }>(
    `SELECT we.id::text, we.exercise_id::text, we.original_label, we.qualifiers
     FROM workout_exercises we
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid`,
    [userId],
  );

  let workoutExercisesLinked = 0;
  for (const block of blocks) {
    const labels: string[] = [...(block.qualifiers ?? [])];
    const paren = block.original_label.match(/\(([^)]+)\)/g) ?? [];
    for (const p of paren) labels.push(p.replace(/^\(|\)$/g, ""));

    let chosen: VariantSpec | null = null;
    for (const lab of labels) {
      const spec = variantSpecForLabel(lab);
      if (spec) {
        chosen = spec;
        break;
      }
    }
    if (!chosen) {
      const exName = exerciseNameById.get(block.exercise_id);
      if (exName) chosen = embeddedVariantFromExerciseName(exName);
    }
    if (!chosen) continue;

    const key = `${block.exercise_id}::${chosen.name}`;
    let vid = variantIds.get(key);
    if (!vid) {
      vid = await ensureVariant(client, userId, block.exercise_id, chosen);
      variantIds.set(key, vid);
    }

    await client.query(
      `UPDATE workout_exercises SET variant_id = $1::uuid, updated_at = now() WHERE id = $2::uuid`,
      [vid, block.id],
    );
    workoutExercisesLinked += 1;
  }

  return { variantsUpserted: variantIds.size, workoutExercisesLinked };
}
