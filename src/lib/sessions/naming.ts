import type { MuscleGroup } from "../catalog/muscleGroups";

/** How a profile prefers session titles to read. */
export type SessionTitleStyle = "muscle_list" | "ppl";

export type PplDay = "Push" | "Pull" | "Legs" | "Upper" | "Full" | "Cardio" | "Other";

const PUSH: ReadonlySet<MuscleGroup> = new Set([
  "chest",
  "front_delts",
  "side_delts",
  "triceps",
]);
const PULL: ReadonlySet<MuscleGroup> = new Set([
  "upper_back",
  "lats",
  "traps",
  "rear_delts",
  "biceps",
  "forearms",
  "lower_back",
]);
const LEGS: ReadonlySet<MuscleGroup> = new Set([
  "quads",
  "hamstrings",
  "glutes",
  "calves",
]);

/** Pretty labels for muscle_list titles (your "Biceps, Back" style). */
const DISPLAY: Partial<Record<MuscleGroup, string>> = {
  chest: "Chest",
  upper_back: "Back",
  lats: "Back",
  traps: "Traps",
  lower_back: "Back",
  front_delts: "Shoulders",
  side_delts: "Shoulders",
  rear_delts: "Rear Delts",
  biceps: "Biceps",
  triceps: "Triceps",
  forearms: "Forearms",
  abs: "Abs",
  obliques: "Abs",
  quads: "Legs",
  hamstrings: "Legs",
  glutes: "Legs",
  calves: "Calves",
  cardio: "Cardio",
};

export function pplBucket(group: MuscleGroup): "push" | "pull" | "legs" | "core" | "cardio" | "skip" {
  if (PUSH.has(group)) return "push";
  if (PULL.has(group)) return "pull";
  if (LEGS.has(group)) return "legs";
  if (group === "abs" || group === "obliques") return "core";
  if (group === "cardio") return "cardio";
  return "skip";
}

export function classifyPplDay(muscles: MuscleGroup[]): PplDay {
  const counts = { push: 0, pull: 0, legs: 0, core: 0, cardio: 0 };
  for (const m of muscles) {
    const b = pplBucket(m);
    if (b === "skip") continue;
    counts[b] += 1;
  }
  const lift = counts.push + counts.pull + counts.legs;
  if (lift === 0 && counts.cardio > 0) return "Cardio";
  if (lift === 0) return "Other";

  const ranked = (
    [
      { bucket: "push" as const, n: counts.push },
      { bucket: "pull" as const, n: counts.pull },
      { bucket: "legs" as const, n: counts.legs },
    ] satisfies { bucket: "push" | "pull" | "legs"; n: number }[]
  ).sort((a, b) => b.n - a.n);

  const top = ranked[0]!;
  const second = ranked[1]!;

  // Mixed upper without a clear winner
  if (top.n > 0 && second.n > 0 && top.n === second.n && top.bucket !== "legs" && second.bucket !== "legs") {
    return "Upper";
  }
  if (counts.push > 0 && counts.pull > 0 && counts.legs > 0) return "Full";
  if (top.bucket === "push") return "Push";
  if (top.bucket === "pull") return "Pull";
  if (top.bucket === "legs") return "Legs";
  return "Other";
}

/**
 * Build a display title.
 * - muscle_list: "Chest, Triceps" / "Biceps, Back" (seed-user style)
 * - ppl: "Push" / "Pull" / "Legs" (default for other profiles)
 */
export function formatSessionTitle(
  muscles: MuscleGroup[],
  style: SessionTitleStyle,
  opts?: { titleRaw?: string | null },
): string {
  // Prefer an existing muscle-list title when style matches and it's already good
  if (style === "muscle_list" && opts?.titleRaw?.trim()) {
    const fromTitle = opts.titleRaw.trim();
    // Keep cardio / custom notes that already look intentional
    if (fromTitle.length <= 48) return fromTitle;
  }

  if (style === "ppl") {
    return classifyPplDay(muscles);
  }

  const labels: string[] = [];
  const seen = new Set<string>();
  for (const m of muscles) {
    const label = DISPLAY[m];
    if (!label || seen.has(label)) continue;
    // Skip pure cardio-only unless it's the only signal
    seen.add(label);
    labels.push(label);
  }
  if (!labels.length) {
    const ppl = classifyPplDay(muscles);
    return ppl === "Other" ? "Workout" : ppl;
  }
  // Cap clutter — your titles are usually 1–3 tokens
  return labels.slice(0, 4).join(", ");
}

/** Infer muscles for a day from exercise primary groups when title is missing/weak. */
export function inferMusclesFromExercises(primaryGroups: (MuscleGroup | null | undefined)[]): MuscleGroup[] {
  const counts = new Map<MuscleGroup, number>();
  for (const g of primaryGroups) {
    if (!g || g === "unclassified" || g === "other") continue;
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([g]) => g);
}

export function resolveSessionTitleStyle(
  preferences: Record<string, unknown> | null | undefined,
  opts?: { isSeedUser?: boolean },
): SessionTitleStyle {
  const raw = preferences?.sessionTitleStyle;
  if (raw === "muscle_list" || raw === "ppl") return raw;
  // Seed profile defaults to muscle-group titles; everyone else gets PPL unless set.
  return opts?.isSeedUser ? "muscle_list" : "ppl";
}
