export function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\+/g, ",")
    .replace(/\band\b/g, ",")
    .replace(/\s*,\s*/g, ",")
    .replace(/,+/g, ",")
    .replace(/\s+/g, " ")
    .replace(/,/g, ", ")
    .trim();
}

/** Synonyms so “Arms, Chest” can match a “Chest, Triceps” plan. */
export const TITLE_TOKEN_ALIASES: Record<string, string[]> = {
  arms: ["arms", "triceps", "biceps", "tricep", "bicep"],
  triceps: ["triceps", "arms", "tricep"],
  biceps: ["biceps", "arms", "bicep"],
  chest: ["chest"],
  back: ["back"],
  shoulders: ["shoulders", "delts", "delt"],
  legs: ["legs", "quads", "hamstrings"],
};

export function tokenMatches(a: string, b: string): boolean {
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const aSet = TITLE_TOKEN_ALIASES[a] ?? [a];
  const bSet = TITLE_TOKEN_ALIASES[b] ?? [b];
  return aSet.some((x) => bSet.includes(x));
}

function canonicalTitleToken(tok: string): string {
  if (["arms", "triceps", "biceps", "tricep", "bicep"].includes(tok)) return "arms";
  if (["shoulders", "delts", "delt"].includes(tok)) return "shoulders";
  if (["legs", "quads", "hamstrings"].includes(tok)) return "legs";
  return tok;
}

/** Collapse variants so “Back, Shoulders” ≈ “Shoulders, Back” and “Cardio, Abs” ≈ Cardio. */
export function collapseWeekdayKey(title: string): string {
  const n = normalizeTitleKey(title);
  if (!n || n === "(untitled)") return n;
  if (n === "cardio" || n.startsWith("cardio,") || n.startsWith("cardio ")) return "cardio";
  const tokens = [...new Set(n.split(", ").filter(Boolean).map(canonicalTitleToken))];
  return tokens.sort().join(", ");
}
