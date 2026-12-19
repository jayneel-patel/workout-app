/**
 * Dynamic weight increment and inverse rep scaling.
 *
 * - Picks sensible weight step increments from the active load and recent movement history:
 *     ~15  -> 1
 *     ~45  -> 2.5 or 5
 *     ~100 -> 5
 *     ~210 -> 5 or 10
 * - When the user changes weight on a new set, scales suggested reps inversely
 *   (heavier -> fewer reps, lighter -> more reps) using an Epley-style load-rep curve.
 */

export function weightStepFor(
  activeWeight: number | null,
  recentWeights: number[] = [],
): number {
  const w = activeWeight != null && Number.isFinite(activeWeight) && activeWeight > 0 ? activeWeight : null;

  // If we have recent distinct weights near today's load (same scale, e.g. within 2x),
  // infer the user's natural jump size on this movement.
  if (w != null && recentWeights.length >= 2) {
    const nearby = [...new Set(recentWeights.filter((x) => Number.isFinite(x) && x > 0 && x >= w * 0.4 && x <= w * 2.2))]
      .sort((a, b) => a - b);
    if (nearby.length >= 2) {
      const diffs: number[] = [];
      for (let i = 1; i < nearby.length; i++) {
        const d = Math.round((nearby[i]! - nearby[i - 1]!) * 100) / 100;
        if (d > 0) diffs.push(d);
      }
      if (diffs.length > 0) {
        diffs.sort((a, b) => a - b);
        const medianDiff = diffs[Math.floor(diffs.length / 2)]!;
        if (w < 25) return medianDiff <= 1.5 ? 1 : 2.5;
        if (w < 60) return medianDiff >= 4.5 ? 5 : 2.5;
        if (w < 160) return medianDiff >= 9 ? 10 : 5;
        return medianDiff >= 8 ? 10 : 5;
      }
    }
  }

  if (w == null) return 5;
  if (w < 25) return 1;
  if (w < 60) return 2.5;
  if (w < 160) return 5;
  // For heavy loads (e.g. 210+), default to 10 when already on a clean 10s multiple, else 5.
  return w % 10 === 0 ? 10 : 5;
}

/** Suggest a default dropset weight (~75–80% of the anchor set, snapped to the movement's step). */
export function defaultDropWeight(
  anchorWeight: number | null,
  recentWeights: number[] = [],
): number | null {
  if (anchorWeight == null || !Number.isFinite(anchorWeight) || anchorWeight <= 0) return null;
  const step = weightStepFor(anchorWeight, recentWeights);
  const target = anchorWeight * 0.78;
  const snapped = Math.round(target / step) * step;
  const dropped = Math.min(anchorWeight - step, snapped);
  return Math.max(step, Math.round(dropped * 100) / 100);
}

/**
 * Given an anchor set (weight x reps) and a newly chosen weight, estimate the
 * corresponding rep target moving inversely with weight.
 */
export function scaleRepsForWeightChange(opts: {
  anchorWeight: number | null;
  anchorReps: number | null;
  nextWeight: number | null;
}): number | null {
  const { anchorWeight, anchorReps, nextWeight } = opts;
  if (
    anchorWeight == null ||
    anchorReps == null ||
    nextWeight == null ||
    !Number.isFinite(anchorWeight) ||
    !Number.isFinite(anchorReps) ||
    !Number.isFinite(nextWeight) ||
    anchorWeight <= 0 ||
    anchorReps <= 0 ||
    nextWeight <= 0
  ) {
    return anchorReps;
  }

  if (Math.abs(nextWeight - anchorWeight) < 0.001) return Math.round(anchorReps);

  // Epley e1RM conservation: e1RM = w * (1 + r / 30) => r2 = 30 * (e1RM / w2 - 1)
  const e1rm = anchorWeight * (1 + anchorReps / 30);
  const rawNext = 30 * (e1rm / nextWeight - 1);
  let rounded = Math.round(rawNext);

  // Guarantee intuitive direction when weight shifts noticeably (>= 3%)
  const pctChange = (nextWeight - anchorWeight) / anchorWeight;
  if (pctChange >= 0.03 && rounded >= anchorReps) {
    rounded = Math.max(1, Math.round(anchorReps) - 1);
  } else if (pctChange <= -0.03 && rounded <= anchorReps) {
    rounded = Math.round(anchorReps) + 1;
  }

  const maxReps = Math.max(30, Math.round(anchorReps * 2));
  return Math.max(1, Math.min(maxReps, rounded));
}
