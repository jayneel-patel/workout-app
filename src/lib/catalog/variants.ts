import type pg from "pg";
import {
  composeVariantLabel,
  comparabilityGroupFor,
  decomposeExerciseName,
  type DecomposedExercise,
  type SetupAttributes,
} from "../exercises/decompose";

export interface VariantSpec extends Partial<SetupAttributes> {
  name: string;
  weightUnit?: "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
  weightBasis?:
    | "total"
    | "per_hand"
    | "per_side"
    | "added_to_bodyweight"
    | "bodyweight_only"
    | "assisted_offset"
    | "unresolved";
  comparabilityGroup?: string;
}

/** Normalize qualifier / embedded-name tags into stable attachment labels. */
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
  // Bare size words — MAG only when not already a bar label
  if (/^long\s*bar$/i.test(t)) return "Long Bar";
  if (/^short$/i.test(t)) return "MAG Short";
  if (/^long$/i.test(t) || /^large$/i.test(t)) return "MAG Long";
  if (/^medium$/i.test(t) || /^med$/i.test(t)) return "MAG Medium";
  if (/^wide$/i.test(t)) return "MAG Wide";
  if (/\d+\s*[wh]\b/i.test(t)) return t.replace(/\s+/g, " ");
  if (/^other$/i.test(t)) return "Other";
  if (/cardio|finish|tot\b/i.test(t)) return null;
  return t;
}

export function variantSpecFromDecomposed(d: DecomposedExercise): VariantSpec {
  const stack = d.attachment != null && /\d+\s*[wh]\b/i.test(d.attachment);
  return {
    name: d.variantLabel,
    implement: d.implement,
    angle: d.angle,
    attachment: d.attachment,
    stance: d.stance,
    grip: d.grip,
    unilateral: d.unilateral,
    station: d.station,
    weightUnit: stack ? "stack_index" : d.implement === "cable" && d.attachment?.startsWith("MAG") ? "lb" : "lb",
    comparabilityGroup: d.comparabilityGroup,
  };
}

const CABLE_ATTACHMENTS = /^(MAG|V Handle|V Bar|Straight Bar|Short Bar|Long Bar|Thick Bar|Rope)/i;

/** Infer implement when still unknown from attachment / movement family. */
export function refineImplement(d: DecomposedExercise): DecomposedExercise {
  let implement = d.implement;
  if (implement === "unknown") {
    if (d.attachment && CABLE_ATTACHMENTS.test(d.attachment)) implement = "cable";
    else if (
      d.baseName === "Lat Pulldown" ||
      d.baseName === "Tricep Pushdown" ||
      d.baseName === "Row" ||
      d.baseName === "Pullover" ||
      d.baseName === "Ab Crunch" ||
      d.attachment === "Bayesian"
    ) {
      implement = "cable";
    }
  }
  if (implement === d.implement) return d;
  const attrs: SetupAttributes = { ...d, implement };
  return {
    ...d,
    implement,
    variantLabel: composeVariantLabel(attrs, d.baseName),
    comparabilityGroup: comparabilityGroupFor(attrs, d.baseName),
  };
}

/** Merge qualifier attachments into a decomposed setup. */
export function enrichWithQualifiers(d: DecomposedExercise, qualifiers: string[]): DecomposedExercise {
  let attachment = d.attachment;
  let station = d.station;
  for (const q of qualifiers) {
    const label = normalizeVariantLabel(q);
    if (!label) continue;
    if (/^#\d/i.test(label) || label === "New") {
      station = station ?? label;
      continue;
    }
    // EZ/barbell already implies the bar — don't stack "Long Bar" as an attachment
    if (
      /^(Long Bar|Short Bar|Thick Bar)$/i.test(label) &&
      (d.implement === "ez_bar" || d.implement === "barbell")
    ) {
      continue;
    }
    if (label === "Default") continue;
    // Prefer MAG Short over a weaker bare label already present
    if (attachment && /^MAG /i.test(label) && attachment === label.replace(/^MAG\s+/i, "")) {
      attachment = label;
      continue;
    }
    if (!attachment) attachment = label;
    else if (!attachment.includes(label)) attachment = `${attachment} · ${label}`;
  }
  const attrs: SetupAttributes = { ...d, attachment, station };
  return refineImplement({
    ...d,
    attachment,
    station,
    variantLabel: composeVariantLabel(attrs, d.baseName),
    comparabilityGroup: comparabilityGroupFor(attrs, d.baseName),
  });
}

/** Update an existing variant's display name and/or setup attributes. */
export async function updateVariant(
  client: pg.PoolClient,
  userId: string,
  variantId: string,
  patch: Partial<VariantSpec> & { name?: string },
): Promise<{ id: string; name: string }> {
  const { rows: existing } = await client.query<{
    id: string;
    exercise_id: string;
    name: string;
    implement: string | null;
    angle: string | null;
    attachment: string | null;
    stance: string | null;
    grip: string | null;
    unilateral: boolean;
    station: string | null;
    weight_unit: string | null;
    weight_basis: string | null;
  }>(
    `SELECT id::text, exercise_id::text, name, implement, angle, attachment, stance, grip, unilateral, station,
            weight_unit::text, weight_basis::text
     FROM exercise_variants WHERE id = $1::uuid AND user_id = $2::uuid`,
    [variantId, userId],
  );
  if (!existing[0]) throw new Error("Variant not found");
  const cur = existing[0];
  const nextName = patch.name?.trim() || cur.name;
  const implement = patch.implement ?? cur.implement;
  const angle = patch.angle !== undefined ? patch.angle : cur.angle;
  const attachment = patch.attachment !== undefined ? patch.attachment : cur.attachment;
  const stance = patch.stance !== undefined ? patch.stance : cur.stance;
  const grip = patch.grip !== undefined ? patch.grip : cur.grip;
  const unilateral = patch.unilateral ?? cur.unilateral;
  const station = patch.station !== undefined ? patch.station : cur.station;
  const attrs = {
    implement: (implement ?? "unknown") as SetupAttributes["implement"],
    angle: angle as SetupAttributes["angle"],
    attachment,
    stance: stance as SetupAttributes["stance"],
    grip,
    unilateral: !!unilateral,
    station,
  };
  const comparabilityGroup = patch.comparabilityGroup ?? comparabilityGroupFor(attrs);

  if (nextName !== cur.name) {
    const { rows: clash } = await client.query<{ id: string }>(
      `SELECT id::text FROM exercise_variants
       WHERE exercise_id = $1::uuid AND name = $2 AND id <> $3::uuid`,
      [cur.exercise_id, nextName, variantId],
    );
    if (clash[0]) throw new Error(`Variant name "${nextName}" already exists on this exercise`);
  }

  const { rows } = await client.query<{ id: string; name: string }>(
    `UPDATE exercise_variants SET
       name = $3,
       implement = $4,
       angle = $5,
       attachment = $6,
       stance = $7,
       grip = $8,
       unilateral = $9,
       station = $10,
       comparability_group = $11,
       weight_unit = coalesce($12::weight_unit, weight_unit),
       weight_basis = coalesce($13::weight_basis, weight_basis),
       updated_at = now()
     WHERE id = $1::uuid AND user_id = $2::uuid
     RETURNING id::text, name`,
    [
      variantId,
      userId,
      nextName,
      implement,
      angle,
      attachment,
      stance,
      grip,
      unilateral,
      station,
      comparabilityGroup,
      patch.weightUnit ?? null,
      patch.weightBasis ?? null,
    ],
  );
  return rows[0]!;
}

export async function ensureVariant(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  spec: VariantSpec,
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO exercise_variants (
       user_id, exercise_id, name, weight_unit, weight_basis, comparability_group,
       implement, angle, attachment, stance, grip, unilateral, station
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4::weight_unit, $5::weight_basis, $6,
       $7, $8, $9, $10, $11, $12, $13
     )
     ON CONFLICT (exercise_id, name) DO UPDATE
       SET weight_unit = COALESCE(EXCLUDED.weight_unit, exercise_variants.weight_unit),
           comparability_group = COALESCE(EXCLUDED.comparability_group, exercise_variants.comparability_group),
           implement = COALESCE(EXCLUDED.implement, exercise_variants.implement),
           angle = COALESCE(EXCLUDED.angle, exercise_variants.angle),
           attachment = COALESCE(EXCLUDED.attachment, exercise_variants.attachment),
           stance = COALESCE(EXCLUDED.stance, exercise_variants.stance),
           grip = COALESCE(EXCLUDED.grip, exercise_variants.grip),
           unilateral = EXCLUDED.unilateral OR exercise_variants.unilateral,
           station = COALESCE(EXCLUDED.station, exercise_variants.station),
           updated_at = now()
     RETURNING id::text`,
    [
      userId,
      exerciseId,
      spec.name,
      spec.weightUnit ?? null,
      spec.weightBasis ?? null,
      spec.comparabilityGroup ?? null,
      spec.implement ?? null,
      spec.angle ?? null,
      spec.attachment ?? null,
      spec.stance ?? null,
      spec.grip ?? null,
      spec.unilateral ?? false,
      spec.station ?? null,
    ],
  );
  return rows[0]!.id;
}

/**
 * Link every workout_exercise to a structured variant derived from
 * original_label + qualifiers (and parent exercise name as fallback).
 */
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

  const variantIds = new Map<string, string>();
  let workoutExercisesLinked = 0;

  for (const block of blocks) {
    const parent = exerciseNameById.get(block.exercise_id) ?? null;
    const sourceName = block.original_label || parent || "";
    let decomposed = decomposeExerciseName(sourceName);
    // Prefer richer attributes from the original label; keep the regrouped parent as base
    if (parent && decomposeExerciseName(parent).baseName === parent) {
      const fromLabel = decomposeExerciseName(block.original_label || parent);
      decomposed =
        fromLabel.variantLabel !== "Default"
          ? { ...fromLabel, baseName: parent }
          : { ...decomposeExerciseName(parent), baseName: parent };
      // Re-run family defaults now that baseName is the parent movement
      if (parent === "Bench Press" && decomposed.implement === "unknown") {
        decomposed = {
          ...decomposed,
          implement: "barbell",
          angle: decomposed.angle ?? "flat",
        };
        const attrs: SetupAttributes = { ...decomposed };
        decomposed = {
          ...decomposed,
          variantLabel: composeVariantLabel(attrs, parent),
          comparabilityGroup: comparabilityGroupFor(attrs, parent),
        };
      }
    }
    decomposed = refineImplement(enrichWithQualifiers(decomposed, block.qualifiers ?? []));
    const spec = variantSpecFromDecomposed(decomposed);
    const key = `${block.exercise_id}::${spec.name}`;
    let vid = variantIds.get(key);
    if (!vid) {
      vid = await ensureVariant(client, userId, block.exercise_id, spec);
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
