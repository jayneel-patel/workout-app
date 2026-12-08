/**
 * Pre-2025 outlier rule (decided by the user).
 *
 * A set dated before 2025 is EXCLUDED from the cleaned data when it contains a shape that never
 * appears in 2025+ logs. Excluded sets are not deleted: their verbatim text is kept in the raw
 * layer and listed in data-private/verification/exclusions-pre2025.json with the reason.
 *
 * Only SHAPE and ISSUE outliers count (segment layout, missing weight, "+ N" reps). Annotation-only
 * words ("no spotter", "failed", "negative") never cause exclusion: the reps and weight are still valid,
 * the tag is kept.
 *
 * Shapes the user has confirmed as valid conventions are never excluded, even if rare in recent data:
 *   - partial reps ("90 x 10 x 5p")          -> kinds containing "partial"
 *   - same-weight "/" continuation ("67.5 x 10 / 5") -> issue continuation_inherited_weight
 *   - drop sets ("47.5 x 2 / 35 x 10")        -> kinds containing "drop"
 */
import type { ParsedFile, ParsedSet } from "../importers/notes/types";

export const PRE2025_RULE = "PRE2025_SHAPE_OUTLIER";
export const CUTOFF_YEAR = 2025;

const CONFIRMED_SHAPE = (k: string) =>
  k.includes("partial") ||
  k.includes("drop") ||
  k === "issue:continuation_inherited_weight" ||
  k === "issue:plus_reps" ||
  k === "issue:rest_pause_extra" ||
  k === "issue:ascending_chain" ||
  k === "issue:range_each" ||
  k === "issue:isometric_hold" ||
  k === "issue:partner_assisted_set" ||
  k === "issue:each_side_reps" ||
  k === "issue:needs_review_modifier_instead_of_reps";
const counts = (k: string) => k.startsWith("kinds:") || k.startsWith("issue:");

export function isPost2025(iso: string | null): boolean {
  return !!iso && Number(iso.slice(0, 4)) >= CUTOFF_YEAR;
}

export function setFeatures(set: ParsedSet): string[] {
  const kinds = [...new Set(set.segments.map((g) => g.kind))].sort().join("+");
  return [
    `kinds:${kinds}`,
    ...set.issues.map((i) => `issue:${i.code}`),
    ...set.tags.map((t) => `tag:${t}`),
  ];
}

export interface ExcludedSet {
  rule: typeof PRE2025_RULE;
  file: string;
  sessionStartLine: number;
  isoDate: string | null;
  sourceLine: number;
  raw: string;
  reasons: string[];
}

export function findPre2025Outliers(files: ParsedFile[]): { excluded: ExcludedSet[]; recentFeatureCounts: Map<string, number> } {
  const recent = new Map<string, number>();
  for (const f of files)
    for (const s of f.sessions)
      if (isPost2025(s.isoDate))
        for (const e of s.exercises)
          for (const set of e.sets) for (const k of setFeatures(set)) recent.set(k, (recent.get(k) ?? 0) + 1);

  const excluded: ExcludedSet[] = [];
  for (const f of files)
    for (const s of f.sessions) {
      if (isPost2025(s.isoDate)) continue;
      for (const e of s.exercises)
        for (const set of e.sets) {
          const reasons = setFeatures(set).filter((k) => counts(k) && !recent.get(k) && !CONFIRMED_SHAPE(k));
          if (reasons.length)
            excluded.push({
              rule: PRE2025_RULE,
              file: f.fileName,
              sessionStartLine: s.startLine,
              isoDate: s.isoDate,
              sourceLine: set.sourceLine,
              raw: set.raw,
              reasons,
            });
        }
    }
  return { excluded, recentFeatureCounts: recent };
}
