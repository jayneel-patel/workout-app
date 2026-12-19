/**
 * Adaptive next-set suggestions — designed for logging without scrolling back
 * to last week, including lighter / off days and dynamic load-appropriate increments.
 */
import { weightStepFor } from "./weightScaling";

export interface LoggedSetSnapshot {
  weight: number | null;
  reps: number | null;
  setNumber: number;
  segmentKind?: string;
}

export interface AdaptContext {
  /** Opening suggestion for set 1 (from history). */
  openingWeight: number | null;
  openingReps: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  /** Explicit lighter-day toggle. */
  lighterDay: boolean;
  /** Scale applied in lighter mode (default 0.85). */
  lighterScale?: number;
  /** Explicit load bump override; otherwise inferred dynamically from active load + history. */
  increment?: number;
  /** Recent distinct historical weights for this movement to infer natural step size. */
  recentWeights?: number[];
  logged: LoggedSetSnapshot[];
}

export interface NextSetSuggestion {
  weight: number | null;
  reps: number | null;
  reason: string;
  /** Session should treat remaining work as a lighter day. */
  detectLighterDay: boolean;
}

function roundLoad(weight: number, increment: number): number {
  if (increment <= 0) return Math.round(weight * 4) / 4;
  return Math.round(weight / increment) * increment;
}

/**
 * Suggest the next working set from what you just did.
 * - Uses dynamic load steps (1 at ~15, 2.5-5 at ~45, 5-10 at ~210)
 * - Crush target → load bump + fewer target reps
 * - Miss target → drop load ~7.5%
 * - Open modestly lighter than history → flag lighter day and scale forward
 *   (huge scale jumps like 15 vs 100 are treated as a different machine scale, not fatigue)
 * - Later sets → slight rep fade so you aren't stuck chasing set-1 reps while fatigued
 */
export function suggestNextSet(ctx: AdaptContext): NextSetSuggestion {
  // Ignore drop segments when determining the next working set baseline
  const mainSets = ctx.logged.filter((s) => !s.segmentKind || s.segmentKind === "main");
  const last = mainSets[mainSets.length - 1];
  const refWeight = last?.weight ?? ctx.openingWeight;
  const increment = ctx.increment ?? weightStepFor(refWeight, ctx.recentWeights ?? []);
  const lighterScale = ctx.lighterScale ?? 0.85;

  if (!last) {
    let w = ctx.openingWeight;
    const r = ctx.openingReps ?? midReps(ctx);
    if (ctx.lighterDay && w != null) {
      w = roundLoad(w * lighterScale, increment);
      return {
        weight: w,
        reps: r,
        reason: "Lighter day — scaled from last session",
        detectLighterDay: true,
      };
    }
    return {
      weight: w,
      reps: r,
      reason: "From last like-for-like session",
      detectLighterDay: false,
    };
  }

  const targetMin = ctx.targetRepsMin;
  const targetMax = ctx.targetRepsMax;
  const opening = ctx.openingWeight;
  let detectLighterDay = ctx.lighterDay;

  // Modestly lighter set 1 (55%–92% of history) -> cascade lighter day.
  // Much smaller (<55%) is likely a different gym/machine numbering scale — adapt to today's load instead.
  if (
    !detectLighterDay &&
    last.setNumber === 1 &&
    last.weight != null &&
    opening != null &&
    opening > 0 &&
    last.weight <= opening * 0.92 &&
    last.weight >= opening * 0.55
  ) {
    detectLighterDay = true;
  }

  let weight = last.weight;
  let reps = last.reps ?? midReps(ctx);
  let reason = "Repeat last set";

  if (last.reps != null && last.weight != null) {
    const high = targetMax ?? (ctx.openingReps != null ? ctx.openingReps + 2 : null);
    const low = targetMin ?? (ctx.openingReps != null ? Math.max(1, ctx.openingReps - 2) : null);

    if (high != null && last.reps >= high) {
      weight = roundLoad(last.weight + increment, increment);
      reps = targetMin ?? Math.max(1, last.reps - 2);
      reason = `Hit ${last.reps} reps — bump load, reset toward target`;
    } else if (low != null && last.reps < low) {
      weight = roundLoad(last.weight * 0.925, increment);
      reps = targetMin ?? last.reps;
      reason = `Under target — drop load for the next set`;
    } else if (last.setNumber >= 3 && reps != null && reps > 1) {
      reps = Math.max(targetMin ?? 1, reps - 1);
      reason = "Same load, one fewer rep (fatigue)";
    } else {
      reason = "Hold load — in the zone";
    }
  }

  if (detectLighterDay && weight != null && last.setNumber === 1 && opening != null) {
    reason =
      weight < (opening ?? weight)
        ? "Lighter day detected — keeping your reduced load"
        : reason;
  } else if (ctx.lighterDay && weight != null && last.setNumber === 0) {
    weight = roundLoad(weight * lighterScale, increment);
  }

  if (last.setNumber > 0 && last.setNumber % 4 === 0) {
    reason += " · consider a setup change next session";
  }

  return { weight, reps, reason, detectLighterDay };
}

function midReps(ctx: AdaptContext): number | null {
  if (ctx.targetRepsMin != null && ctx.targetRepsMax != null) {
    return Math.round((ctx.targetRepsMin + ctx.targetRepsMax) / 2);
  }
  return ctx.openingReps;
}

/** Scale an opening suggestion when lighter-day is on before any sets. */
export function applyLighterDayToOpening(
  weight: number | null,
  lighterDay: boolean,
  scale = 0.85,
  increment?: number,
  recentWeights: number[] = [],
): number | null {
  if (!lighterDay || weight == null) return weight;
  const step = increment ?? weightStepFor(weight, recentWeights);
  return roundLoad(weight * scale, step);
}
