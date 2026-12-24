import type pg from "pg";
import {
  comparabilityGroupFor,
  composeVariantLabel,
  decomposeExerciseName,
  type Angle,
  type Implement,
  type SetupAttributes,
  type Stance,
} from "../exercises/decompose";
import { ensureVariant, normalizeVariantLabel, refineImplement } from "./variants";

export type CreatedVariant = {
  id: string;
  name: string;
  implement: string | null;
  angle: string | null;
  attachment: string | null;
  created: boolean;
};

const IMPLEMENTS = new Set<Implement>([
  "barbell",
  "dumbbell",
  "smith",
  "cable",
  "machine",
  "plate_loaded",
  "ez_bar",
  "bodyweight",
  "unknown",
]);

function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function asImplement(value: string | null | undefined): Implement {
  return value && IMPLEMENTS.has(value as Implement) ? (value as Implement) : "unknown";
}

function asAngle(value: string | null | undefined): Angle | null {
  return value === "flat" || value === "incline" || value === "decline" ? value : null;
}

function asStance(value: string | null | undefined): Stance | null {
  return value === "seated" || value === "standing" || value === "lying" ? value : null;
}

/** A typed phrase that already names equipment or angle, rather than only an attachment. */
function looksLikeSetupPhrase(typed: string): boolean {
  return (
    /[·|]/.test(typed) ||
    /^(incline|decline|flat|cable|dumbbell|dumbell|barbell|smith|machine|plate[- ]?loaded|ez|bodyweight|seated|standing)\b/i.test(
      typed,
    )
  );
}

/**
 * Save a new setup under one movement.
 * A bare name such as "Rope" becomes an attachment on that movement.
 * The saved setup stays available for later workouts and progress charts.
 */
export async function createUserVariant(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  rawName: string,
  currentVariantId?: string | null,
): Promise<CreatedVariant> {
  const typed = cleanName(rawName);
  if (!typed) throw new Error("Type an attachment name");
  if (typed.length > 60) throw new Error("Keep the attachment name under 60 characters");

  const exercise = await client.query<{ id: string; canonical_name: string }>(
    `SELECT id::text, canonical_name
     FROM exercises
     WHERE id = $1::uuid AND user_id = $2::uuid AND archived_at IS NULL`,
    [exerciseId, userId],
  );
  const movement = exercise.rows[0];
  if (!movement) throw new Error("Movement not found");

  const existing = await client.query<{
    id: string;
    name: string;
    implement: string | null;
    angle: string | null;
    attachment: string | null;
    stance: string | null;
    grip: string | null;
    unilateral: boolean;
    station: string | null;
  }>(
    `SELECT id::text, name, implement, angle, attachment, stance, grip, unilateral, station
     FROM exercise_variants
     WHERE user_id = $1::uuid AND exercise_id = $2::uuid
     ORDER BY name`,
    [userId, exerciseId],
  );

  const sameName = existing.rows.find((row) => row.name.toLowerCase() === typed.toLowerCase());
  if (sameName) {
    return {
      id: sameName.id,
      name: sameName.name,
      implement: sameName.implement,
      angle: sameName.angle,
      attachment: sameName.attachment,
      created: false,
    };
  }

  const current = currentVariantId
    ? existing.rows.find((row) => row.id === currentVariantId) ?? null
    : null;

  let attrs: SetupAttributes;
  if (looksLikeSetupPhrase(typed)) {
    const decomposed = refineImplement({
      ...decomposeExerciseName(`${movement.canonical_name} ${typed}`),
      baseName: movement.canonical_name,
    });
    attrs = {
      implement: decomposed.implement,
      angle: decomposed.angle,
      attachment: decomposed.attachment,
      stance: decomposed.stance,
      grip: decomposed.grip,
      unilateral: decomposed.unilateral,
      station: decomposed.station,
    };
  } else {
    const attachment = normalizeVariantLabel(typed) ?? typed;
    const already = existing.rows.find(
      (row) =>
        (row.attachment ?? "").toLowerCase() === attachment.toLowerCase() &&
        (!current?.implement || row.implement === current.implement),
    );
    if (already) {
      return {
        id: already.id,
        name: already.name,
        implement: already.implement,
        angle: already.angle,
        attachment: already.attachment,
        created: false,
      };
    }
    attrs = {
      implement: asImplement(current?.implement),
      angle: asAngle(current?.angle),
      attachment,
      stance: asStance(current?.stance),
      grip: null,
      unilateral: false,
      station: null,
    };
  }

  const refined = refineImplement({
    ...attrs,
    baseName: movement.canonical_name,
    variantLabel: "",
    comparabilityGroup: "",
  });
  const name = composeVariantLabel(refined, movement.canonical_name);
  const named = existing.rows.find((row) => row.name.toLowerCase() === name.toLowerCase());
  if (named) {
    return {
      id: named.id,
      name: named.name,
      implement: named.implement,
      angle: named.angle,
      attachment: named.attachment,
      created: false,
    };
  }

  const variantId = await ensureVariant(client, userId, exerciseId, {
    name,
    implement: refined.implement,
    angle: refined.angle,
    attachment: refined.attachment,
    stance: refined.stance,
    grip: refined.grip,
    unilateral: refined.unilateral,
    station: refined.station,
    weightUnit: "lb",
    comparabilityGroup: comparabilityGroupFor(refined, movement.canonical_name),
  });

  return {
    id: variantId,
    name,
    implement: refined.implement,
    angle: refined.angle,
    attachment: refined.attachment,
    created: true,
  };
}
