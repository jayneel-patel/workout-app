import type pg from "pg";
import { judgePair } from "./judgment";
import { editDistance, nearSubset, sameTokenBag, tokenKey } from "./keys";

export type MergeReason = "same_tokens" | "near_subset" | "typo";

export interface ExerciseRow {
  id: string;
  canonicalName: string;
  uses: number;
  aliases: string[];
  /** Distinct linked variant names (catalog), most-used first */
  variants: string[];
  /** Latest workout date for this exercise, if any */
  lastPerformedOn: string | null;
  /** True if any linked set is on/after analytics floor (2025-01-01) */
  inAnalyticsWindow: boolean;
}

export interface MergeProposal {
  reason: MergeReason;
  confidence: "high" | "medium" | "low";
  /** Suggested survivor = most uses, then longest canonical name */
  keepId: string;
  memberIds: string[];
  members: ExerciseRow[];
  note: string;
}

export async function loadUserExercises(client: pg.PoolClient, userId: string): Promise<ExerciseRow[]> {
  const { rows } = await client.query<{
    id: string;
    canonical_name: string;
    uses: string;
    aliases: string[] | null;
    variants: string[] | null;
    last_performed_on: string | null;
    analytics_uses: string;
  }>(
    `SELECT e.id::text,
            e.canonical_name,
            count(we.id)::text AS uses,
            max(w.performed_on)::text AS last_performed_on,
            count(we.id) FILTER (WHERE w.performed_on >= '2025-01-01')::text AS analytics_uses,
            coalesce(
              (SELECT array_agg(a.alias_text ORDER BY a.alias_text)
               FROM exercise_aliases a WHERE a.exercise_id = e.id),
              ARRAY[e.canonical_name]::text[]
            ) AS aliases,
            coalesce(
              (SELECT array_agg(name ORDER BY uses DESC, name)
               FROM (
                 SELECT v.name, count(we2.id) AS uses
                 FROM exercise_variants v
                 LEFT JOIN workout_exercises we2 ON we2.variant_id = v.id
                 WHERE v.exercise_id = e.id
                 GROUP BY v.name
               ) x),
              ARRAY[]::text[]
            ) AS variants
     FROM exercises e
     LEFT JOIN workout_exercises we ON we.exercise_id = e.id
     LEFT JOIN workouts w ON w.id = we.workout_id
     WHERE e.user_id = $1::uuid AND e.archived_at IS NULL
     GROUP BY e.id, e.canonical_name
     ORDER BY count(we.id) DESC, e.canonical_name`,
    [userId],
  );
  return rows.map((r) => ({
    id: r.id,
    canonicalName: r.canonical_name,
    uses: Number(r.uses),
    aliases: r.aliases ?? [r.canonical_name],
    variants: r.variants ?? [],
    lastPerformedOn: r.last_performed_on,
    inAnalyticsWindow: Number(r.analytics_uses) > 0,
  }));
}

/** Propose merges — never auto-applies. Safe to show in CLI/UI for approval. */
export function proposeMerges(exercises: ExerciseRow[]): MergeProposal[] {
  const proposals: MergeProposal[] = [];
  const claimed = new Set<string>();

  // 1) Exact token-bag groups
  const byToken = new Map<string, ExerciseRow[]>();
  for (const e of exercises) {
    const k = tokenKey(e.canonicalName);
    if (!k) continue;
    const list = byToken.get(k) ?? [];
    list.push(e);
    byToken.set(k, list);
  }
  for (const [key, group] of byToken) {
    if (group.length < 2) continue;
    for (const e of group) claimed.add(e.id);
    proposals.push(makeProposal(group, "same_tokens", "high", `Same words (order ignored): "${key}"`));
  }

  // 2) Near-subset pairs (not already claimed)
  const rest = exercises.filter((e) => !claimed.has(e.id));
  const usedPair = new Set<string>();
  for (let i = 0; i < rest.length; i++) {
    for (let j = i + 1; j < rest.length; j++) {
      const a = rest[i]!;
      const b = rest[j]!;
      if (!nearSubset(a.canonicalName, b.canonicalName, 1)) continue;
      if (judgePair(a.canonicalName, b.canonicalName) === "keep") continue;
      const pairKey = [a.id, b.id].sort().join(":");
      if (usedPair.has(pairKey)) continue;
      usedPair.add(pairKey);
      proposals.push(
        makeProposal([a, b], "near_subset", "medium", `One name is almost a subset of the other`),
      );
    }
  }

  // 3) Typo pairs: edit distance 1–2 on normalized names, length ≥ 6, not already in a high proposal together
  const inHigh = new Set(proposals.filter((p) => p.confidence === "high").flatMap((p) => p.memberIds));
  for (let i = 0; i < exercises.length; i++) {
    for (let j = i + 1; j < exercises.length; j++) {
      const a = exercises[i]!;
      const b = exercises[j]!;
      if (inHigh.has(a.id) && inHigh.has(b.id)) continue;
      if (sameTokenBag(a.canonicalName, b.canonicalName)) continue;
      const na = a.canonicalName.length;
      const nb = b.canonicalName.length;
      if (Math.min(na, nb) < 6) continue;
      if (Math.abs(na - nb) > 2) continue;
      const d = editDistance(a.canonicalName, b.canonicalName);
      if (d < 1 || d > 2) continue;
      const pairKey = [a.id, b.id].sort().join(":");
      if (usedPair.has(pairKey)) continue;
      usedPair.add(pairKey);
      proposals.push(
        makeProposal([a, b], "typo", d === 1 ? "medium" : "low", `Edit distance ${d} (possible typo)`),
      );
    }
  }

  return proposals.sort((a, b) => {
    const rank = { high: 0, medium: 1, low: 2 };
    return rank[a.confidence] - rank[b.confidence] || b.members.reduce((s, m) => s + m.uses, 0) - a.members.reduce((s, m) => s + m.uses, 0);
  });
}

function makeProposal(
  members: ExerciseRow[],
  reason: MergeReason,
  confidence: MergeProposal["confidence"],
  note: string,
): MergeProposal {
  const sorted = [...members].sort((a, b) => b.uses - a.uses || b.canonicalName.length - a.canonicalName.length);
  return {
    reason,
    confidence,
    keepId: sorted[0]!.id,
    memberIds: sorted.map((m) => m.id),
    members: sorted,
    note,
  };
}
