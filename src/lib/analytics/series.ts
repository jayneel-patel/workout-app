import { comparabilityKey, type SeriesPoint, type StrengthPoint } from "./types";

/** Best weight / e1RM / session volume per day for one exercise(+variant). */
export function buildProgressSeries(
  points: StrengthPoint[],
  exerciseId: string,
  variantId: string | null | undefined,
): SeriesPoint[] {
  const filtered = points.filter((p) => {
    if (p.exerciseId !== exerciseId) return false;
    if (variantId === undefined) return true;
    return (p.variantId ?? null) === variantId;
  });

  const byDate = new Map<string, StrengthPoint[]>();
  for (const p of filtered) {
    const list = byDate.get(p.performedOn) ?? [];
    list.push(p);
    byDate.set(p.performedOn, list);
  }

  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rows]) => {
      let bestWeight: number | null = null;
      let bestE1rm: number | null = null;
      let sessionVolume = 0;
      let hasVol = false;
      for (const r of rows) {
        if (r.weight != null && (bestWeight == null || r.weight > bestWeight)) bestWeight = r.weight;
        if (r.e1rmEstimated != null && (bestE1rm == null || r.e1rmEstimated > bestE1rm)) {
          bestE1rm = r.e1rmEstimated;
        }
        if (r.volume != null) {
          sessionVolume += r.volume;
          hasVol = true;
        }
      }
      return {
        date,
        bestWeight,
        bestE1rm,
        sessionVolume: hasVol ? Math.round(sessionVolume) : null,
      };
    });
}

export function topExercisesBySessions(
  points: StrengthPoint[],
  limit = 12,
): { exerciseId: string; exerciseName: string; name: string; sessions: number; key: string }[] {
  const map = new Map<
    string,
    { exerciseId: string; exerciseName: string; name: string; days: Set<string>; variantId: string | null }
  >();
  for (const p of points) {
    const key = comparabilityKey(p.exerciseId, p.variantId);
    const cur = map.get(key) ?? {
      exerciseId: p.exerciseId,
      exerciseName: p.exerciseName,
      name: p.variantName ? `${p.exerciseName} · ${p.variantName}` : p.exerciseName,
      days: new Set<string>(),
      variantId: p.variantId,
    };
    cur.days.add(p.performedOn);
    map.set(key, cur);
  }
  return [...map.entries()]
    .map(([key, v]) => ({
      exerciseId: v.exerciseId,
      exerciseName: v.exerciseName,
      name: v.name,
      sessions: v.days.size,
      key,
      variantId: v.variantId,
    }))
    .sort((a, b) => b.sessions - a.sessions)
    .slice(0, limit)
    .map(({ exerciseId, exerciseName, name, sessions, key }) => ({
      exerciseId,
      exerciseName,
      name,
      sessions,
      key,
    }));
}

/** Top movements by session count — setups combined (post-catalog default for featured charts). */
export function topMovementsBySessions(
  points: StrengthPoint[],
  limit = 12,
): { exerciseId: string; exerciseName: string; sessions: number; setups: number }[] {
  const map = new Map<
    string,
    { exerciseId: string; exerciseName: string; days: Set<string>; variants: Set<string> }
  >();
  for (const p of points) {
    const cur = map.get(p.exerciseId) ?? {
      exerciseId: p.exerciseId,
      exerciseName: p.exerciseName,
      days: new Set<string>(),
      variants: new Set<string>(),
    };
    cur.days.add(p.performedOn);
    if (p.variantId) cur.variants.add(p.variantId);
    map.set(p.exerciseId, cur);
  }
  return [...map.values()]
    .map((v) => ({
      exerciseId: v.exerciseId,
      exerciseName: v.exerciseName,
      sessions: v.days.size,
      setups: Math.max(1, v.variants.size),
    }))
    .sort((a, b) => b.sessions - a.sessions || a.exerciseName.localeCompare(b.exerciseName))
    .slice(0, limit);
}
