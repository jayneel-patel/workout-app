import type pg from "pg";
import { epleyE1rm } from "./e1rm";
import { ANALYTICS_FLOOR_DATE } from "./floor";
import type { StrengthPoint } from "./types";

/**
 * Load PR/e1RM-eligible segments.
 * Defaults to the analytics floor (2025-01-01); pass an earlier `since` for full history.
 */
export async function loadStrengthPoints(
  client: pg.PoolClient,
  userId: string,
  opts: {
    exerciseId?: string;
    since?: string;
    until?: string;
    muscleGroup?: string;
    implement?: string;
    angle?: string;
    attachment?: string;
    grip?: string;
  } = {},
): Promise<StrengthPoint[]> {
  const params: unknown[] = [userId];
  let filter = "";
  const since = opts.since ?? ANALYTICS_FLOOR_DATE;
  params.push(since);
  filter += ` AND ves.performed_on >= $${params.length}::date`;

  if (opts.exerciseId) {
    params.push(opts.exerciseId);
    filter += ` AND ves.exercise_id = $${params.length}::uuid`;
  }
  if (opts.until) {
    params.push(opts.until);
    filter += ` AND ves.performed_on <= $${params.length}::date`;
  }
  if (opts.muscleGroup && opts.muscleGroup !== "all") {
    params.push(opts.muscleGroup);
    filter += ` AND e.primary_muscle_group = $${params.length}::muscle_group`;
  }
  if (opts.implement && opts.implement !== "all") {
    params.push(opts.implement);
    filter += ` AND v.implement = $${params.length}`;
  }
  if (opts.angle && opts.angle !== "all") {
    params.push(opts.angle === "flat" ? "flat" : opts.angle);
    // treat null angle as flat for filtering
    filter += ` AND coalesce(v.angle, 'flat') = $${params.length}`;
  }
  if (opts.attachment && opts.attachment !== "all") {
    params.push(opts.attachment);
    filter += ` AND v.attachment = $${params.length}`;
  }
  if (opts.grip && opts.grip !== "all") {
    params.push(opts.grip);
    filter += ` AND v.grip = $${params.length}`;
  }

  const { rows } = await client.query<{
    id: string;
    performed_on: string;
    exercise_id: string;
    exercise_name: string;
    variant_id: string | null;
    variant_name: string | null;
    implement: string | null;
    angle: string | null;
    attachment: string | null;
    stance: string | null;
    grip: string | null;
    weight_logged: string | null;
    reps: string | null;
    weight_unit: string;
    weight_kind: string;
    segment_kind: string;
  }>(
    `SELECT ves.id::text,
            ves.performed_on::text,
            ves.exercise_id::text,
            e.canonical_name AS exercise_name,
            ves.variant_id::text,
            v.name AS variant_name,
            v.implement,
            v.angle,
            v.attachment,
            v.stance,
            v.grip,
            ves.weight_logged::text,
            ves.reps::text,
            ves.weight_unit::text,
            ves.weight_kind::text,
            ves.segment_kind::text
     FROM v_effective_segments ves
     JOIN exercises e ON e.id = ves.exercise_id
     LEFT JOIN exercise_variants v ON v.id = ves.variant_id
     WHERE ves.user_id = $1::uuid
       AND ves.segment_kind IN ('main', 'continuation')
       AND ves.reps IS NOT NULL
       AND (
         (ves.weight_kind IN ('external', 'added') AND ves.weight_logged IS NOT NULL
           AND ves.weight_unit IN ('lb', 'kg'))
         OR ves.weight_kind = 'bodyweight'
       )
       ${filter}
     ORDER BY ves.performed_on, ves.id`,
    params,
  );

  return rows.map((r) => {
    const weight = r.weight_logged != null ? Number(r.weight_logged) : null;
    const reps = r.reps != null ? Number(r.reps) : null;
    // Skip absurd loads for charts (notes typos / stack misreads) — keep in DB, omit from graphs
    const e1rm =
      weight != null &&
      reps != null &&
      r.weight_kind !== "bodyweight" &&
      weight > 0 &&
      weight <= 1000 &&
      reps > 0 &&
      reps <= 50
        ? epleyE1rm(weight, reps)
        : null;
    const volume =
      weight != null &&
      reps != null &&
      r.weight_kind !== "bodyweight" &&
      weight > 0 &&
      weight <= 1000 &&
      reps > 0 &&
      reps <= 50
        ? weight * reps
        : null;
    const chartable =
      r.weight_kind === "bodyweight"
        ? reps != null && reps > 0 && reps <= 50
        : weight != null &&
          reps != null &&
          weight > 0 &&
          weight <= 1000 &&
          reps > 0 &&
          reps <= 50;
    if (!chartable) {
      return null;
    }
    return {
      setId: r.id,
      performedOn: r.performed_on,
      exerciseId: r.exercise_id,
      exerciseName: r.exercise_name,
      variantId: r.variant_id,
      variantName: r.variant_name,
      implement: r.implement,
      angle: r.angle,
      attachment: r.attachment,
      stance: r.stance,
      grip: r.grip,
      weight: r.weight_kind === "bodyweight" ? null : weight,
      reps,
      weightUnit: r.weight_unit,
      weightKind: r.weight_kind,
      e1rmEstimated: e1rm,
      volume,
    };
  }).filter((p): p is StrengthPoint => p != null);
}
