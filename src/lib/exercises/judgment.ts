/**
 * Judgment merges for leftover proposals.
 * Hard rules: pull≠push, machine≠plain, plate≠plain, smith≠bar, incline≠flat≠decline,
 * rope≠non-rope, MAG sizes distinct, preacher/hammer/reverse/spider distinct techniques.
 */
import { normalizeAlias } from "../import/normalize";
import { tokens } from "./keys";

export type Judgment = "merge" | "keep";

const t = (name: string) => new Set(tokens(name));
const has = (set: Set<string>, w: string) => set.has(w);
const hasAny = (set: Set<string>, ws: string[]) => ws.some((w) => set.has(w));

function flagDiff(a: Set<string>, b: Set<string>, flag: string): boolean {
  return has(a, flag) !== has(b, flag);
}

export function judgePair(aName: string, bName: string): Judgment {
  const a = t(aName);
  const b = t(bName);
  const na = normalizeAlias(aName);
  const nb = normalizeAlias(bName);

  // pull vs push (except tricep rope pull-down ≡ rope pushdown)
  const aPull = [...a].some((w) => w.includes("pull"));
  const bPull = [...b].some((w) => w.includes("pull"));
  const aPush = [...b].some((w) => w.includes("push")) || [...a].some((w) => w.includes("push"));
  const bPush = [...b].some((w) => w.includes("push"));
  const aHasPush = [...a].some((w) => w.includes("push"));
  const bHasPush = [...b].some((w) => w.includes("push"));
  if ((aPull && bHasPush) || (bPull && aHasPush)) {
    const ropeTricep =
      has(a, "rope") &&
      has(b, "rope") &&
      (has(a, "tricep") || has(b, "tricep") || has(a, "triceps") || has(b, "triceps"));
    if (!ropeTricep) return "keep";
  }

  // angle
  if (flagDiff(a, b, "incline") || flagDiff(a, b, "decline")) return "keep";

  // smith vs not
  if (flagDiff(a, b, "smith")) return "keep";

  // machine vs not — but smith+machine ≈ smith
  const aMachine = has(a, "machine") && !has(a, "smith");
  const bMachine = has(b, "machine") && !has(b, "smith");
  if (aMachine !== bMachine) return "keep";

  // plate vs not
  if (flagDiff(a, b, "plate") && flagDiff(a, b, "plates")) {
    /* both false ok */
  }
  if (has(a, "plate") !== has(b, "plate")) return "keep";

  // mag vs not / mag size
  if (flagDiff(a, b, "mag")) return "keep";
  if (has(a, "mag") && has(b, "mag")) {
    for (const size of ["wide", "short", "medium", "large", "xs"]) {
      if (flagDiff(a, b, size) && (has(a, size) || has(b, size))) {
        const aSize = ["wide", "short", "medium", "large", "xs"].find((s) => has(a, s));
        const bSize = ["wide", "short", "medium", "large", "xs"].find((s) => has(b, s));
        if (aSize && bSize && aSize !== bSize) return "keep";
      }
    }
  }

  // rope vs not
  if (flagDiff(a, b, "rope")) return "keep";

  // technique flags
  for (const tech of ["preacher", "reverse", "hammer", "spider", "bayesian"]) {
    if (flagDiff(a, b, tech)) return "keep";
  }
  if (flagDiff(a, b, "single")) return "keep";

  // leg curl ≠ curl
  if ((has(a, "leg") && has(a, "curl")) !== (has(b, "leg") && has(b, "curl"))) return "keep";

  // high-to-low ≠ low-to-high
  if (na.includes("high to low") && nb.includes("low to high")) return "keep";
  if (nb.includes("high to low") && na.includes("low to high")) return "keep";

  // Too-vague names
  if (na === "dumbbell" || nb === "dumbbell") return "keep";
  if (na === "incline" || nb === "incline" || na === "decline" || nb === "decline") return "keep";
  if (na === "abs" || nb === "abs") return "keep";

  // cable vs not — pushdowns are cable by nature; bayesian curl ± cable word
  if (flagDiff(a, b, "cable")) {
    const ok =
      (na.includes("pushdown") && nb.includes("pushdown")) ||
      na.includes("bayesian") ||
      nb.includes("bayesian") ||
      (na.includes("high to low") && nb.includes("high to low"));
    // do NOT merge cable fly into machine/plain fly, or cable rear delt into #2 machine
    if (!ok) return "keep";
  }

  // dumbbell vs plain — exceptions below
  if (flagDiff(a, b, "dumbbell") && flagDiff(a, b, "dumbell")) {
    /* ignore */
  }
  if (has(a, "dumbbell") !== has(b, "dumbbell")) {
    const ok =
      (na.includes("raise") && nb.includes("raise")) ||
      (na.includes("squeeze") && nb.includes("squeeze")) ||
      (na.includes("arnold") && nb.includes("arnold")) ||
      (na.includes("dips") && nb.includes("dips")) ||
      (na.includes("dip") && nb.includes("dip")) ||
      (na.includes("shrug") && nb.includes("shrug")) ||
      (na.includes("spider") && nb.includes("spider")) ||
      (na.includes("preacher") && nb.includes("preacher")) ||
      // seated/standing curl plain ↔ dumbbell curl same posture
      (na.includes("curl") &&
        nb.includes("curl") &&
        ((has(a, "seated") && has(b, "seated")) || (has(a, "standing") && has(b, "standing"))));
    if (!ok) return "keep";
  }

  // ez vs not — preacher exception, 10-9-8 exception
  if (flagDiff(a, b, "ez")) {
    const ok =
      (na.includes("preacher") && nb.includes("preacher")) || (na.includes("10-9-8") && nb.includes("10-9-8"));
    if (!ok) return "keep";
  }

  // seated vs standing
  if (flagDiff(a, b, "seated") && flagDiff(a, b, "standing")) {
    /* both false */
  }
  if (has(a, "seated") !== has(b, "seated")) {
    // default lower row ↔ seated lower row
    const ok = na.includes("row") && nb.includes("row") && (na.includes("default") || nb.includes("default"));
    if (!ok && !(has(a, "standing") || has(b, "standing"))) {
      // one seated one not
      if (!ok) return "keep";
    }
  }
  if (has(a, "standing") !== has(b, "standing")) {
    const ok =
      (na.includes("pushdown") && nb.includes("pushdown")) ||
      (na.includes("curl") && nb.includes("curl") && has(a, "dumbbell") === has(b, "dumbbell"));
    // standing hammer vs hammer — blocked by not both standing
    if (!ok) return "keep";
  }

  // Shared identity: enough overlapping content words
  const stop = new Set([
    "the",
    "a",
    "an",
    "and",
    "of",
    "with",
    "bar",
    "barbell",
    "flat",
    "normal",
    "regular",
    "standard",
    "default",
    "other",
    "slow",
    "focused",
    "unweighted",
    "loaded",
    "machine", // already matched
  ]);
  const content = (set: Set<string>) => [...set].filter((w) => !stop.has(w));
  const ca = new Set(content(a));
  const cb = new Set(content(b));
  const inter = [...ca].filter((w) => cb.has(w));
  if (inter.length === 0) return "keep";

  // If one is almost abbreviation of the other, merge
  const onlyA = [...ca].filter((w) => !cb.has(w));
  const onlyB = [...cb].filter((w) => !ca.has(w));
  const optional = new Set([
    "press",
    "extension",
    "bench",
    "chest",
    "lat",
    "lower",
    "fly",
    "raise",
    "curl",
    "row",
    "bicep",
    "tricep",
    "triceps",
    "shoulder",
    "overhead",
    "cable",
    "dumbbell",
    "straight",
    "sit",
    "up",
    "situp",
    "situps",
  ]);

  if (onlyA.every((w) => optional.has(w)) && onlyB.every((w) => optional.has(w))) {
    return "merge";
  }

  // known synonym families
  if (na.includes("skull") && nb.includes("skull")) return "merge";
  if (na.includes("10-9-8") && nb.includes("10-9-8")) return "merge";
  if (na.includes("21-7") && nb.includes("21-7")) return "merge";
  if (na.includes("sit") && nb.includes("sit") && (na.includes("decline") || nb.includes("decline"))) return "merge";
  if (na.includes("shrug") && nb.includes("shrug")) return "merge";
  if (na.includes("leg raise") && nb.includes("leg raise")) return "merge";

  return "keep";
}
