/**
 * Derive muscle groups from workout titles and exercise names.
 * Titles = session intent; exercise names = finer primary when clear.
 */

export type MuscleGroup =
  | "chest"
  | "upper_back"
  | "lats"
  | "traps"
  | "lower_back"
  | "front_delts"
  | "side_delts"
  | "rear_delts"
  | "biceps"
  | "triceps"
  | "forearms"
  | "abs"
  | "obliques"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "calves"
  | "cardio"
  | "other"
  | "unclassified";

const TITLE_ALIASES: { re: RegExp; groups: MuscleGroup[] }[] = [
  { re: /\bchest\b/i, groups: ["chest"] },
  { re: /\btriceps?\b/i, groups: ["triceps"] },
  { re: /\bbiceps?\b/i, groups: ["biceps"] },
  { re: /\bforearms?\b/i, groups: ["forearms"] },
  { re: /\bshoulders?\b/i, groups: ["front_delts", "side_delts"] },
  { re: /\bdelts?\b/i, groups: ["front_delts", "side_delts"] },
  { re: /\bback\b/i, groups: ["upper_back", "lats"] },
  { re: /\barms?\b/i, groups: ["biceps", "triceps"] },
  { re: /\babs?\b/i, groups: ["abs"] },
  { re: /\bobliques?\b/i, groups: ["obliques"] },
  { re: /\bcardio\b/i, groups: ["cardio"] },
  { re: /\blegs?\b/i, groups: ["quads", "hamstrings", "glutes"] },
  { re: /\bglutes?\b/i, groups: ["glutes"] },
  { re: /\bquads?\b/i, groups: ["quads"] },
  { re: /\bhamstrings?\b/i, groups: ["hamstrings"] },
];

/** Ordered specific → general name heuristics. */
const NAME_RULES: { re: RegExp; group: MuscleGroup }[] = [
  { re: /\brear\s*delt/i, group: "rear_delts" },
  { re: /\blateral\s*raise/i, group: "side_delts" },
  { re: /\bside\s*raise/i, group: "side_delts" },
  { re: /\bfront\s*raise/i, group: "front_delts" },
  { re: /\bshoulder\s*press/i, group: "front_delts" },
  { re: /\bupright\s*row/i, group: "traps" },
  { re: /\bface\s*pull/i, group: "rear_delts" },
  { re: /\bdeadhang|\bdead\s*hang/i, group: "lats" },
  { re: /\barnold\s*press/i, group: "front_delts" },
  { re: /\bsqueeze\s*press/i, group: "chest" },
  { re: /\bjm\s*press/i, group: "triceps" },
  { re: /\blat\s*pulldown|\bpulldown|\bpull[\s-]?up|\bchin[\s-]?up/i, group: "lats" },
  { re: /\bseated\s+.*row|\blower\s*row|\bcable\s*row|\bbarbell\s*row|\bpendlay|\bchest[\s-]?supported\s*row/i, group: "upper_back" },
  { re: /\bback\s*extension|\bhyperextension|\broman\s*dead|rdl|stiff[\s-]?leg/i, group: "lower_back" },
  { re: /\bdeadlift/i, group: "lower_back" },
  { re: /\bshrug/i, group: "traps" },
  { re: /\bchest\s*fly|\bfly\b|\bpec\b|\bbench\b|\bchest\s*press|\bincline.*press|\ddecline.*press/i, group: "chest" },
  { re: /\bpush[\s-]?up/i, group: "chest" },
  { re: /\bskull|\btricep|\bpushdown|\bdips?\b|\boverhead.*extension/i, group: "triceps" },
  // Leg curl before generic curl (otherwise "Leg Curl" → biceps)
  { re: /\bleg\s*curl|\bhamstring/i, group: "hamstrings" },
  { re: /\bcurl|\bhammer\b|\bpreacher|\bbayesian/i, group: "biceps" },
  { re: /\bwrist|\bforearm|\breverse\s*curl/i, group: "forearms" },
  { re: /\bcrunch|\bcable\s*ab|\bab\s|plank|leg\s*raise/i, group: "abs" },
  { re: /\boblique/i, group: "obliques" },
  { re: /\bsquat|\bleg\s*press|\bleg\s*extension|\blunge/i, group: "quads" },
  { re: /\bhip\s*thrust|\bglute|\bkickback/i, group: "glutes" },
  { re: /\bcalf/i, group: "calves" },
  { re: /\bcardio|\btreadmill|\bike\b|\belliptical/i, group: "cardio" },
];

export function muscleGroupsFromTitle(titleRaw: string | null | undefined): MuscleGroup[] {
  if (!titleRaw?.trim()) return [];
  const found: MuscleGroup[] = [];
  const seen = new Set<MuscleGroup>();
  for (const { re, groups } of TITLE_ALIASES) {
    if (!re.test(titleRaw)) continue;
    for (const g of groups) {
      if (seen.has(g)) continue;
      seen.add(g);
      found.push(g);
    }
  }
  return found;
}

export function muscleGroupFromExerciseName(name: string): MuscleGroup {
  for (const { re, group } of NAME_RULES) {
    if (re.test(name)) return group;
  }
  return "unclassified";
}

/** Prefer specific name heuristic; else majority vote from session titles. */
export function resolveExerciseMuscleGroup(
  canonicalName: string,
  titleVotes: MuscleGroup[],
): MuscleGroup {
  const fromName = muscleGroupFromExerciseName(canonicalName);
  if (fromName !== "unclassified") return fromName;

  if (!titleVotes.length) return "unclassified";
  const counts = new Map<MuscleGroup, number>();
  for (const g of titleVotes) {
    if (g === "cardio" || g === "other" || g === "unclassified") continue;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  let best: MuscleGroup = "unclassified";
  let bestN = 0;
  for (const [g, n] of counts) {
    if (n > bestN) {
      best = g;
      bestN = n;
    }
  }
  return bestN > 0 ? best : "unclassified";
}
