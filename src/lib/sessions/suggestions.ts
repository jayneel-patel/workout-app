import type pg from "pg";
import { ANALYTICS_FLOOR_DATE } from "../analytics/floor";
import { lookupStartingLoad } from "../onboarding/estimateStarts";
import type { StartingLoad } from "../onboarding/types";

export interface FirstSetSuggestion {
  exerciseId: string;
  variantId: string | null;
  weight: number | null;
  reps: number | null;
  weightUnit: string | null;
  weightKind: string;
  performedOn: string | null;
  source: "last_like_for_like" | "last_any_setup" | "onboarding_estimate" | "none";
  label: string;
}

/**
 * Suggest opening weight × reps from recent history, else onboarding starting loads.
 */
export async function suggestFirstSet(
  client: pg.PoolClient,
  userId: string,
  opts: {
    exerciseId: string;
    variantId?: string | null;
    since?: string;
    exerciseName?: string;
  },
): Promise<FirstSetSuggestion> {
  const since = opts.since ?? ANALYTICS_FLOOR_DATE;
  const base = {
    exerciseId: opts.exerciseId,
    variantId: opts.variantId ?? null,
  };

  if (opts.variantId) {
    const hit = await latestSet(client, userId, {
      exerciseId: opts.exerciseId,
      variantId: opts.variantId,
      since,
    });
    if (hit) {
      return {
        ...base,
        ...hit,
        source: "last_like_for_like",
        label: formatLabel(hit),
      };
    }
  }

  const any = await latestSet(client, userId, {
    exerciseId: opts.exerciseId,
    variantId: null,
    since,
  });
  if (any) {
    return {
      ...base,
      ...any,
      source: "last_any_setup",
      label: formatLabel(any),
    };
  }

  const onboarding = await onboardingFallback(client, userId, opts.exerciseId, opts.exerciseName);
  if (onboarding) return { ...base, ...onboarding };

  return {
    ...base,
    weight: null,
    reps: null,
    weightUnit: null,
    weightKind: "unknown",
    performedOn: null,
    source: "none",
    label: "No prior set — finish onboarding for estimates",
  };
}

async function onboardingFallback(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  exerciseName?: string,
): Promise<{
  weight: number | null;
  reps: number | null;
  weightUnit: string | null;
  weightKind: string;
  performedOn: string | null;
  source: "onboarding_estimate";
  label: string;
} | null> {
  const { rows } = await client.query<{
    preferences: { startingLoads?: StartingLoad[] };
    canonical_name: string;
  }>(
    `SELECT u.preferences, e.canonical_name
     FROM users u
     JOIN exercises e ON e.id = $2::uuid
     WHERE u.id = $1::uuid`,
    [userId, exerciseId],
  );
  const row = rows[0];
  if (!row) return null;
  const loads = row.preferences?.startingLoads;
  if (!Array.isArray(loads) || !loads.length) return null;

  const hit = lookupStartingLoad(loads, exerciseName ?? row.canonical_name);
  if (!hit) return null;

  return {
    weight: hit.weight > 0 ? hit.weight : null,
    reps: hit.reps,
    weightUnit: hit.weightUnit,
    weightKind: hit.weight > 0 ? "external" : "bodyweight",
    performedOn: null,
    source: "onboarding_estimate",
    label: `Onboarding estimate · ${hit.label}`,
  };
}

async function latestSet(
  client: pg.PoolClient,
  userId: string,
  opts: { exerciseId: string; variantId: string | null; since: string },
): Promise<{
  weight: number | null;
  reps: number | null;
  weightUnit: string | null;
  weightKind: string;
  performedOn: string;
} | null> {
  const params: unknown[] = [userId, opts.exerciseId, opts.since];
  let variantFilter = "";
  if (opts.variantId) {
    params.push(opts.variantId);
    variantFilter = ` AND we.variant_id = $${params.length}::uuid`;
  }

  const { rows } = await client.query<{
    weight_logged: string | null;
    reps: string | null;
    weight_unit: string;
    weight_kind: string;
    performed_on: string;
  }>(
    `SELECT ws.weight_logged::text, ws.reps::text, ws.weight_unit::text,
            ws.weight_kind::text, w.performed_on::text
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     LEFT JOIN import_batches b ON b.id = w.import_batch_id
     WHERE w.user_id = $1::uuid
       AND we.exercise_id = $2::uuid
       AND w.performed_on >= $3::date
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND ws.segment_kind IN ('main', 'continuation')
       AND ws.excluded_from_strength = false
       AND ws.reps IS NOT NULL
       AND (
         w.source IN ('manual', 'template')
         OR b.validation_status = 'signed_off'
       )
       ${variantFilter}
     ORDER BY w.performed_on DESC, ws.set_number DESC, ws.segment_index DESC
     LIMIT 1`,
    params,
  );

  const row = rows[0];
  if (!row) return null;
  return {
    weight: row.weight_logged != null ? Number(row.weight_logged) : null,
    reps: row.reps != null ? Number(row.reps) : null,
    weightUnit: row.weight_unit,
    weightKind: row.weight_kind,
    performedOn: row.performed_on,
  };
}

function formatLabel(hit: {
  weight: number | null;
  reps: number | null;
  weightUnit: string | null;
  performedOn: string;
}): string {
  const w =
    hit.weight != null
      ? `${hit.weight}${hit.weightUnit === "lb" || hit.weightUnit === "kg" ? hit.weightUnit : ""}`
      : "BW";
  const r = hit.reps != null ? `× ${hit.reps}` : "";
  return `${w} ${r}`.trim() + ` · ${hit.performedOn}`;
}
