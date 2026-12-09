/**
 * Adaptive next-set suggestions — designed for logging without scrolling back
 * to last week, including lighter / off days that should cascade through the session.
 */

export interface LoggedSetSnapshot {
  weight: number | null;
  reps: number | null;
  setNumber: number;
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
  /** Preferred load bump when crushing a set (lb/kg). */
  increment?: number;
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
 * - Crush target → small load bump (or keep load, raise reps toward max)
 * - Miss target → drop load ~7.5%
 * - Open much lighter than history → flag lighter day and scale forward
 * - Later sets → slight rep fade so you aren't stuck chasing set-1 reps while fatigued
 */
export function suggestNextSet(ctx: AdaptContext): NextSetSuggestion {
  const increment = ctx.increment ?? 2.5;
  const lighterScale = ctx.lighterScale ?? 0.85;
  const last = ctx.logged[ctx.logged.length - 1];
  if (!last) {
    let w = ctx.openingWeight;
    let r = ctx.openingReps ?? midReps(ctx);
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

  // Set 1 much lighter than history → cascade lighter day
  if (
    !detectLighterDay &&
    last.setNumber === 1 &&
    last.weight != null &&
    opening != null &&
    opening > 0 &&
    last.weight <= opening * 0.92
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
      // Fatigue: keep load, shave a rep so the sheet stays honest
      reps = Math.max(targetMin ?? 1, reps - 1);
      reason = "Same load, one fewer rep (fatigue)";
    } else {
      reason = "Hold load — in the zone";
    }
  }

  if (detectLighterDay && weight != null && last.setNumber === 1 && opening != null) {
    // After detecting lighter day on set 1, don't double-penalize if they already logged light
    reason =
      weight < (opening ?? weight)
        ? "Lighter day detected — keeping your reduced load"
        : reason;
  } else if (ctx.lighterDay && weight != null && last.setNumber === 0) {
    weight = roundLoad(weight * lighterScale, increment);
  }

  // Soft variety cue every 4th set suggestion via reason (UI can show)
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
  increment = 2.5,
): number | null {
  if (!lighterDay || weight == null) return weight;
  return roundLoad(weight * scale, increment);
}
