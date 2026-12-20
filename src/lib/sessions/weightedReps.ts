/**
 * Load-weighted ("effective") rep tracker for a movement.
 *
 * Scales each set's reps relative to the movement's reference working load:
 *   >= 1.20× ref → 2.0×  (heavy top single / overload)
 *   >= 1.05× ref → 1.5×  (hard working set above baseline)
 *   >= 0.85× ref → 1.0×  (standard working weight)
 *   >= 0.65× ref → 0.75× (moderate / back-off)
 *   <  0.65× ref → 0.5×  (light / warm-up / pump)
 *
 * Each scaled set is rounded up to the nearest integer, then summed.
 */

export interface WeightedSetInput {
  weight: number | null;
  reps: number | null;
  /** Drop segments count 1:1 — burnout work after a heavy set is not a light backoff. */
  isDrop?: boolean;
}

export interface WeightedSetDetail {
  rawReps: number;
  scale: number;
  weightedReps: number;
}

export interface MovementWeightedReps {
  rawTotal: number;
  weightedTotal: number;
  referenceWeight: number | null;
  perSet: WeightedSetDetail[];
}

export function repWeightScale(weight: number | null, referenceWeight: number | null): number {
  if (weight == null || weight <= 0 || referenceWeight == null || referenceWeight <= 0) {
    return 1;
  }
  const ratio = weight / referenceWeight;
  if (ratio >= 1.2) return 2;
  if (ratio >= 1.05) return 1.5;
  if (ratio >= 0.85) return 1;
  if (ratio >= 0.65) return 0.75;
  return 0.5;
}

/**
 * Resolve the movement's baseline working weight:
 * - Prefer historical suggestionWeight when available (anchors today's sets against your usual load).
 * - Otherwise derive from today's logged sets: if multiple weights exist, use 85% of the top load
 *   so light warm-ups drop to 0.5×/0.75× and top sets earn 1.5×; if all sets share one load, use it (1.0×).
 */
export function resolveReferenceWeight(
  sets: WeightedSetInput[],
  suggestionWeight: number | null,
): number | null {
  if (suggestionWeight != null && suggestionWeight > 0) {
    return suggestionWeight;
  }
  const weights = sets
    .filter((s) => !s.isDrop)
    .map((s) => s.weight)
    .filter((w): w is number => w != null && Number.isFinite(w) && w > 0);
  if (weights.length === 0) return null;
  const max = Math.max(...weights);
  const min = Math.min(...weights);
  if (max === min) return max;
  return max * 0.85;
}

export function computeWeightedReps(
  sets: WeightedSetInput[],
  suggestionWeight: number | null = null,
): MovementWeightedReps {
  const referenceWeight = resolveReferenceWeight(sets, suggestionWeight);
  let rawTotal = 0;
  let weightedTotal = 0;
  const perSet: WeightedSetDetail[] = [];

  for (const s of sets) {
    const raw = s.reps != null && Number.isFinite(s.reps) && s.reps > 0 ? s.reps : 0;
    const scale = s.isDrop ? 1 : repWeightScale(s.weight, referenceWeight);
    const weighted = raw > 0 ? Math.ceil(raw * scale) : 0;
    rawTotal += raw;
    weightedTotal += weighted;
    perSet.push({ rawReps: raw, scale, weightedReps: weighted });
  }

  return {
    rawTotal: Math.round(rawTotal * 10) / 10,
    weightedTotal,
    referenceWeight,
    perSet,
  };
}
