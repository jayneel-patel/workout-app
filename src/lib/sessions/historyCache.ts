import type pg from "pg";
import { ANALYTICS_FLOOR_DATE } from "../analytics/floor";
import type { FirstSetSuggestion } from "./suggestions";

export interface CachedMovementHistory {
  weight: number | null;
  reps: number | null;
  weightUnit: string | null;
  weightKind: string;
  performedOn: string;
  /** Distinct recent weights logged for this movement (newest first, up to 12). */
  recentWeights: number[];
}

export interface UserHistorySnapshot {
  loadedAt: number;
  since: string;
  byVariant: Map<string, CachedMovementHistory>;
  byExercise: Map<string, CachedMovementHistory>;
}

const globalForHistoryCache = globalThis as typeof globalThis & {
  __workoutHistoryCache?: Map<string, UserHistorySnapshot>;
};

function cacheMap(): Map<string, UserHistorySnapshot> {
  if (!globalForHistoryCache.__workoutHistoryCache) {
    globalForHistoryCache.__workoutHistoryCache = new Map();
  }
  return globalForHistoryCache.__workoutHistoryCache;
}

/** Invalidate cached prior-workout baselines whenever published history changes in Postgres. */
export function invalidateUserHistoryCache(userId?: string): void {
  const map = cacheMap();
  if (userId) {
    for (const k of map.keys()) {
      if (k === userId || k.startsWith(`${userId}:`)) map.delete(k);
    }
  } else {
    map.clear();
  }
}

/**
 * Load a user's prior workout baselines in one cached pass and keep in memory
 * until invalidated by a DB-backed history write.
 */
export async function getUserHistorySnapshot(
  client: pg.PoolClient,
  userId: string,
  since = ANALYTICS_FLOOR_DATE,
): Promise<UserHistorySnapshot> {
  const map = cacheMap();
  const cacheKey = `${userId}:${since}`;
  const existing = map.get(cacheKey);
  if (existing) return existing;

  const { rows } = await client.query<{
    exercise_id: string;
    variant_id: string | null;
    weight_logged: string | null;
    reps: string | null;
    weight_unit: string | null;
    weight_kind: string;
    performed_on: string;
  }>(
    `SELECT we.exercise_id::text,
            we.variant_id::text,
            ws.weight_logged::text,
            ws.reps::text,
            ws.weight_unit::text,
            ws.weight_kind::text,
            w.performed_on::text
     FROM workout_sets ws
     JOIN workout_exercises we ON we.id = ws.workout_exercise_id
     JOIN workouts w ON w.id = we.workout_id
     WHERE w.user_id = $1::uuid
       AND w.status NOT IN ('planned', 'skipped', 'in_progress')
       AND w.performed_on >= $2::date
       AND we.skipped_at IS NULL
       AND ws.segment_index = 1
       AND (ws.weight_logged IS NOT NULL OR ws.reps IS NOT NULL)
     ORDER BY w.performed_on DESC, w.session_ordinal DESC, ws.set_number ASC`,
    [userId, since],
  );

  const weightsByVariant = new Map<string, number[]>();
  const weightsByExercise = new Map<string, number[]>();
  const byVariant = new Map<string, CachedMovementHistory>();
  const byExercise = new Map<string, CachedMovementHistory>();

  for (const r of rows) {
    const w = r.weight_logged != null ? Number(r.weight_logged) : null;
    const reps = r.reps != null ? Number(r.reps) : null;

    if (w != null && Number.isFinite(w) && w > 0) {
      const exW = weightsByExercise.get(r.exercise_id) ?? [];
      if (exW.length < 12 && !exW.includes(w)) {
        exW.push(w);
        weightsByExercise.set(r.exercise_id, exW);
      }
      if (r.variant_id) {
        const vk = `${r.exercise_id}:${r.variant_id}`;
        const vW = weightsByVariant.get(vk) ?? [];
        if (vW.length < 12 && !vW.includes(w)) {
          vW.push(w);
          weightsByVariant.set(vk, vW);
        }
      }
    }

    if (r.variant_id) {
      const vk = `${r.exercise_id}:${r.variant_id}`;
      if (!byVariant.has(vk)) {
        byVariant.set(vk, {
          weight: w,
          reps,
          weightUnit: r.weight_unit,
          weightKind: r.weight_kind,
          performedOn: r.performed_on,
          recentWeights: [],
        });
      }
    }
    if (!byExercise.has(r.exercise_id)) {
      byExercise.set(r.exercise_id, {
        weight: w,
        reps,
        weightUnit: r.weight_unit,
        weightKind: r.weight_kind,
        performedOn: r.performed_on,
        recentWeights: [],
      });
    }
  }

  for (const [exId, hit] of byExercise) {
    hit.recentWeights = weightsByExercise.get(exId) ?? [];
  }
  for (const [vk, hit] of byVariant) {
    const exId = vk.split(":")[0]!;
    hit.recentWeights = weightsByVariant.get(vk) ?? weightsByExercise.get(exId) ?? [];
  }

  const snapshot: UserHistorySnapshot = {
    loadedAt: Date.now(),
    since,
    byVariant,
    byExercise,
  };
  map.set(cacheKey, snapshot);
  return snapshot;
}

export function lookupCachedHistory(
  snapshot: UserHistorySnapshot,
  exerciseId: string,
  variantId?: string | null,
): { hit: CachedMovementHistory | null; match: "last_like_for_like" | "last_any_setup" | "none" } {
  if (variantId) {
    const exact = snapshot.byVariant.get(`${exerciseId}:${variantId}`);
    if (exact) return { hit: exact, match: "last_like_for_like" };
  }
  const ex = snapshot.byExercise.get(exerciseId);
  if (ex) return { hit: ex, match: "last_any_setup" };
  return { hit: null, match: "none" };
}

export function suggestionFromCachedHit(
  exerciseId: string,
  variantId: string | null,
  hit: CachedMovementHistory,
  match: "last_like_for_like" | "last_any_setup",
): FirstSetSuggestion {
  const w =
    hit.weight != null ? `${hit.weight}${hit.weightUnit === "kg" ? "kg" : ""}` : "BW";
  const r = hit.reps != null ? `× ${hit.reps}` : "";
  const label = `${w} ${r}`.trim() + ` · ${hit.performedOn}`;
  return {
    exerciseId,
    variantId,
    weight: hit.weight,
    reps: hit.reps,
    weightUnit: hit.weightUnit,
    weightKind: hit.weightKind,
    performedOn: hit.performedOn,
    source: match,
    label,
    recentWeights: hit.recentWeights,
  };
}
