import type pg from "pg";
import { normalizeAlias } from "../import/normalize";
import {
  comparabilityGroupFor,
  composeVariantLabel,
  decomposeExerciseName,
  type SetupAttributes,
} from "../exercises/decompose";
import { muscleGroupFromExerciseName } from "./muscleGroups";
import {
  ensureVariant,
  refineImplement,
  variantSpecFromDecomposed,
  type VariantSpec,
} from "./variants";

export interface ResolvedCatalogEntry {
  exerciseId: string;
  exerciseName: string;
  variantId: string;
  variantName: string;
  createdExercise: boolean;
  createdVariant: boolean;
}

/** Find or create an active exercise by canonical / decomposed base name. */
export async function ensureExercise(
  client: pg.PoolClient,
  userId: string,
  name: string,
): Promise<{ id: string; canonicalName: string; created: boolean }> {
  const baseName = decomposeExerciseName(name).baseName;
  const key = normalizeAlias(baseName);

  const { rows: hit } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL
       AND lower(canonical_name) = lower($2)
     LIMIT 1`,
    [userId, baseName],
  );
  if (hit[0]) {
    return { id: hit[0].id, canonicalName: hit[0].canonical_name, created: false };
  }

  // Also match via normalized alias equality on existing names
  const { rows: all } = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name FROM exercises
     WHERE user_id = $1::uuid AND archived_at IS NULL`,
    [userId],
  );
  const soft = all.find((e) => normalizeAlias(e.canonical_name) === key);
  if (soft) {
    return { id: soft.id, canonicalName: soft.canonical_name, created: false };
  }

  const muscle = muscleGroupFromExerciseName(baseName);
  const ins = await client.query<{ id: string }>(
    `INSERT INTO exercises (
       user_id, canonical_name, primary_muscle_group, equipment_type, category, source
     ) VALUES (
       $1::uuid, $2, $3::muscle_group, 'unknown', 'other', 'user'
     )
     RETURNING id::text`,
    [userId, baseName, muscle],
  );
  return { id: ins.rows[0]!.id, canonicalName: baseName, created: true };
}

/** Resolve exercise + variant from a free-text label and/or structured setup attrs. */
export async function resolveExerciseWithVariant(
  client: pg.PoolClient,
  userId: string,
  input: {
    label: string;
    exerciseId?: string;
    variantId?: string;
    /** Structured setup for a new or matching variant */
    setup?: Partial<SetupAttributes>;
  },
): Promise<ResolvedCatalogEntry> {
  if (input.variantId && input.exerciseId) {
    const { rows } = await client.query<{ name: string; exercise_id: string; ename: string }>(
      `SELECT v.name, v.exercise_id::text, e.canonical_name AS ename
       FROM exercise_variants v
       JOIN exercises e ON e.id = v.exercise_id
       WHERE v.id = $1::uuid AND v.user_id = $2::uuid AND e.id = $3::uuid`,
      [input.variantId, userId, input.exerciseId],
    );
    if (rows[0]) {
      return {
        exerciseId: rows[0].exercise_id,
        exerciseName: rows[0].ename,
        variantId: input.variantId,
        variantName: rows[0].name,
        createdExercise: false,
        createdVariant: false,
      };
    }
  }

  const exercise = input.exerciseId
    ? await client
        .query<{ id: string; canonical_name: string }>(
          `SELECT id::text, canonical_name FROM exercises
           WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
          [input.exerciseId, userId],
        )
        .then((r) =>
          r.rows[0]
            ? { id: r.rows[0].id, canonicalName: r.rows[0].canonical_name, created: false }
            : ensureExercise(client, userId, input.label),
        )
    : await ensureExercise(client, userId, input.label);

  let decomposed = refineImplement(decomposeExerciseName(input.label || exercise.canonicalName));
  if (input.setup) {
    decomposed = refineImplement({
      ...decomposed,
      ...input.setup,
      baseName: exercise.canonicalName,
      implement: input.setup.implement ?? decomposed.implement,
      angle: input.setup.angle !== undefined ? input.setup.angle : decomposed.angle,
      attachment:
        input.setup.attachment !== undefined ? input.setup.attachment : decomposed.attachment,
      stance: input.setup.stance !== undefined ? input.setup.stance : decomposed.stance,
      grip: input.setup.grip !== undefined ? input.setup.grip : decomposed.grip,
      unilateral: input.setup.unilateral ?? decomposed.unilateral,
      station: input.setup.station !== undefined ? input.setup.station : decomposed.station,
      variantLabel: decomposed.variantLabel,
      comparabilityGroup: decomposed.comparabilityGroup,
    });
    decomposed = {
      ...decomposed,
      baseName: exercise.canonicalName,
      variantLabel: composeVariantLabel(decomposed, exercise.canonicalName),
      comparabilityGroup: comparabilityGroupFor(decomposed, exercise.canonicalName),
    };
  } else {
    decomposed = {
      ...decomposed,
      baseName: exercise.canonicalName,
      variantLabel: composeVariantLabel(decomposed, exercise.canonicalName),
      comparabilityGroup: comparabilityGroupFor(decomposed, exercise.canonicalName),
    };
  }

  const spec: VariantSpec = variantSpecFromDecomposed(decomposed);
  const before = await client.query<{ id: string }>(
    `SELECT id::text FROM exercise_variants WHERE exercise_id = $1::uuid AND name = $2`,
    [exercise.id, spec.name],
  );
  const variantId = await ensureVariant(client, userId, exercise.id, spec);

  return {
    exerciseId: exercise.id,
    exerciseName: exercise.canonicalName,
    variantId,
    variantName: spec.name,
    createdExercise: exercise.created,
    createdVariant: !before.rows[0],
  };
}

export async function listVariantsForExercise(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
): Promise<
  {
    id: string;
    name: string;
    implement: string | null;
    angle: string | null;
    attachment: string | null;
    stance: string | null;
    grip: string | null;
  }[]
> {
  const { rows } = await client.query<{
    id: string;
    name: string;
    implement: string | null;
    angle: string | null;
    attachment: string | null;
    stance: string | null;
    grip: string | null;
  }>(
    `SELECT id::text, name, implement, angle, attachment, stance, grip
     FROM exercise_variants
     WHERE user_id = $1::uuid AND exercise_id = $2::uuid
     ORDER BY name`,
    [userId, exerciseId],
  );
  return rows;
}
