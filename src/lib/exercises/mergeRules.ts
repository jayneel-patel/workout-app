/**
 * Rules for which exercise names may be merged.
 *
 * Keep separate:
 * - machine vs free-weight / “normal”
 * - smith vs bar/normal
 * - plate-loaded vs normal (esp. lat pulldown)
 * - cable / dumbbell / MAG variants vs plain
 * - incline vs flat/normal vs decline
 *
 * Treat as the same (merge into most-used):
 * - bar / barbell / flat / standard / normal / regular as filler on an otherwise identical movement
 *   e.g. Barbell Bench Press ≈ Bench Press, Bar Bench Press ≈ Bench Press
 */
import { normalizeAlias } from "../import/normalize";
import { tokenKey, tokens } from "./keys";

/** Equipment / implement — must match on both sides (or be only filler on one side). */
export const EQUIPMENT = new Set([
  "machine",
  "smith",
  "plate",
  "plates",
  "cable",
  "cables",
  "dumbbell",
  "dumbbells",
  "dumbell", // typo form
  "db",
  "kettlebell",
  "mag",
  "band",
  "bands",
  "rope",
  "ez",
  "bodyweight",
  "assisted",
]);

/** Angle / bench style — must match. */
export const ANGLE = new Set(["incline", "decline"]);

/** Position / stance — keep separate when only one side has it. */
export const POSITION = new Set([
  "seated",
  "standing",
  "lying",
  "prone",
  "single",
  "one",
  "arm",
  "legs",
  "leg",
]);

/**
 * Words that mean “default barbell / flat / unmarked” and can be ignored when
 * comparing to a plain name.
 */
export const FILLER = new Set([
  "bar",
  "barbell",
  "flat",
  "standard",
  "normal",
  "regular",
  "olympic",
  "default",
  "the",
  "a",
  "an",
  "and",
  "of",
  "with",
]);

export function significantTokens(name: string): string[] {
  return tokens(name).filter((t) => !FILLER.has(t));
}

export function equipmentTokens(name: string): Set<string> {
  return new Set(tokens(name).filter((t) => EQUIPMENT.has(t)));
}

export function angleTokens(name: string): Set<string> {
  return new Set(tokens(name).filter((t) => ANGLE.has(t)));
}

function setEq(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function setSubset(small: Set<string>, large: Set<string>): boolean {
  for (const x of small) if (!large.has(x)) return false;
  return true;
}

/**
 * After removing filler words, token bags must be identical.
 * Equipment and angle sets must be equal (so machine≠plain, incline≠flat, plate≠plain).
 */
export function sameMovement(a: string, b: string): boolean {
  if (!setEq(equipmentTokens(a), equipmentTokens(b))) return false;
  if (!setEq(angleTokens(a), angleTokens(b))) return false;

  const sa = significantTokens(a).sort().join(" ");
  const sb = significantTokens(b).sort().join(" ");
  if (!sa || !sb) return false;
  return sa === sb;
}

/**
 * Near-subset merge: allowed only when the only differing tokens are FILLER
 * (bar/barbell/flat/…) or pure plurals already handled elsewhere.
 * Rejects machine/plate/smith/cable/dumbbell/incline/decline mismatches.
 */
export function canMergeNames(a: string, b: string): boolean {
  if (sameMovement(a, b)) return true;

  // Block explicit false friends even if token math slips
  const na = normalizeAlias(a);
  const nb = normalizeAlias(b);
  const pair = (x: string, y: string, re1: RegExp, re2: RegExp) =>
    (re1.test(x) && re2.test(y)) || (re2.test(x) && re1.test(y));
  if (pair(na, nb, /\bpull[\s-]?down\b/, /\bpush[\s-]?down\b/)) return false;
  if (pair(na, nb, /\bincline\b/, /\bdecline\b/)) return false;
  if (pair(na, nb, /\bhigh to low\b/, /\blow to high\b/)) return false;

  if (!setEq(equipmentTokens(a), equipmentTokens(b))) return false;
  if (!setEq(angleTokens(a), angleTokens(b))) return false;

  const ta = new Set(significantTokens(a));
  const tb = new Set(significantTokens(b));
  if (ta.size === 0 || tb.size === 0) return false;

  // One side's significant tokens must equal the other (fillers already stripped)
  if (setEq(ta, tb)) return true;

  // Or differ only by tokens that are still in FILLER on the raw name
  // (shouldn't happen after significantTokens) — fallback: raw tokens minus filler
  const ra = new Set(tokens(a));
  const rb = new Set(tokens(b));
  const onlyA = [...ra].filter((t) => !rb.has(t));
  const onlyB = [...rb].filter((t) => !ra.has(t));
  const extras = [...onlyA, ...onlyB];
  if (!extras.length) return tokenKey(a) === tokenKey(b);
  return extras.every((t) => FILLER.has(t));
}

/** Prefer the most-used name; tie-break toward the shorter “common” label. */
export function pickCanonicalKeep<T extends { uses: number; canonicalName: string }>(members: T[]): T {
  return [...members].sort((a, b) => {
    if (b.uses !== a.uses) return b.uses - a.uses;
    // Prefer fewer filler words (Bench Press over Barbell Bench Press) when uses tie
    const fa = tokens(a.canonicalName).filter((t) => FILLER.has(t)).length;
    const fb = tokens(b.canonicalName).filter((t) => FILLER.has(t)).length;
    if (fa !== fb) return fa - fb;
    return a.canonicalName.length - b.canonicalName.length;
  })[0]!;
}

export function describeModifiers(name: string): string {
  const eq = [...equipmentTokens(name)];
  const ang = [...angleTokens(name)];
  return [...eq, ...ang].join(",") || "plain";
}
