import type pg from "pg";
import { ANALYTICS_FLOOR_DATE } from "../analytics/floor";
import { lookupStartingLoad } from "../onboarding/estimateStarts";
import type { StartingLoad } from "../onboarding/types";
import {
  getUserHistorySnapshot,
  lookupCachedHistory,
  suggestionFromCachedHit,
} from "./historyCache";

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
  recentWeights: number[];
}

/**
 * Suggest opening weight × reps from the 1-time cached history snapshot,
 * falling back to onboarding starting loads when no history exists.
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

  const snapshot = await getUserHistorySnapshot(client, userId, since);
  const { hit, match } = lookupCachedHistory(snapshot, opts.exerciseId, opts.variantId);
  if (hit && match !== "none") {
    const baseSuggestion = suggestionFromCachedHit(opts.exerciseId, opts.variantId ?? null, hit, match);
    const { applyIncrementProgression } = await import("./progression");
    return applyIncrementProgression(client, userId, baseSuggestion);
  }

  const onboarding = await onboardingFallback(client, userId, opts.exerciseId, opts.exerciseName);
  if (onboarding) return { ...base, ...onboarding, recentWeights: [] };

  return {
    ...base,
    weight: null,
    reps: null,
    weightUnit: null,
    weightKind: "unknown",
    performedOn: null,
    source: "none",
    label: "No recent history — pick a comfortable weight",
    recentWeights: [],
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
