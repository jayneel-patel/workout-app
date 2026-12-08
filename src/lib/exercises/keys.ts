import { normalizeAlias } from "../import/normalize";

const STOP = new Set(["the", "a", "an", "and", "of", "with"]);

/** Token bag used for merge proposals (order-insensitive). Not used as the DB alias key. */
export function tokenKey(name: string): string {
  return normalizeAlias(name)
    .split(" ")
    .filter((t) => t && !STOP.has(t))
    .sort()
    .join(" ");
}

export function tokens(name: string): string[] {
  return tokenKey(name).split(" ").filter(Boolean);
}

/** True when A and B share the same token bag (e.g. "EZ Preacher Curl" ≈ "Preacher EZ Curl"). */
export function sameTokenBag(a: string, b: string): boolean {
  return tokenKey(a) === tokenKey(b) && tokenKey(a).length > 0;
}

/**
 * Soft match: smaller token set is a subset of the larger, and the larger adds at most
 * `maxExtra` tokens (e.g. "Incline Bench" ⊂ "Incline Bench Press").
 */
export function nearSubset(a: string, b: string, maxExtra = 1): boolean {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (ta.size === 0 || tb.size === 0) return false;
  const [small, large] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
  if (large.size - small.size > maxExtra || large.size === small.size) return false;
  for (const t of small) if (!large.has(t)) return false;
  return true;
}

/** Tiny edit-distance for typo proposals (dumbell / dumbbell). */
export function editDistance(a: string, b: string): number {
  const s = normalizeAlias(a);
  const t = normalizeAlias(b);
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  const prev = new Array<number>(t.length + 1);
  const cur = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= t.length; j++) prev[j] = cur[j]!;
  }
  return prev[t.length]!;
}
