/**
 * Auto-resolve merge proposals with equipment/angle rules.
 * Keeps the most-used name (preferring the plain common label on ties).
 *
 *   npm run exercises:resolve
 *
 * Never merges: machine↔plain, smith↔bar, plate↔plain, cable/dumbbell/MAG mismatches,
 * incline↔flat/decline. Does merge: Barbell/Bar/Flat Bench Press → Bench Press, etc.
 */
import { closePool, withClient, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { judgePair } from "../src/lib/exercises/judgment";
import { canMergeNames, pickCanonicalKeep } from "../src/lib/exercises/mergeRules";
import { mergeExercises } from "../src/lib/exercises/mergeExercises";
import { loadUserExercises, proposeMerges, type MergeProposal } from "../src/lib/exercises/proposeMerges";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function eligible(p: MergeProposal): boolean {
  const names = p.members.map((m) => m.canonicalName);
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i]!;
      const b = names[j]!;
      if (canMergeNames(a, b)) continue;
      if (judgePair(a, b) === "merge") continue;
      return false;
    }
  }
  return true;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  let applied = 0;

  for (let guard = 0; guard < 500; guard++) {
    const proposals = await withClient(async (client) => {
      const exercises = await loadUserExercises(client, userId);
      return proposeMerges(exercises)
        .filter(eligible)
        .sort((a, b) => {
          const rank = { same_tokens: 0, typo: 1, near_subset: 2 } as const;
          return rank[a.reason] - rank[b.reason];
        });
    });
    if (!proposals.length) break;

    const next = proposals[0]!;
    const keep = pickCanonicalKeep(next.members);
    const mergeIds = next.members.filter((m) => m.id !== keep.id).map((m) => m.id);
    if (!mergeIds.length) break;

    await withTransaction((client) =>
      mergeExercises(
        client,
        userId,
        keep.id,
        mergeIds,
        `Resolve ${next.reason}: keep most-used/common "${keep.canonicalName}"`,
      ),
    );
    applied += 1;
    console.log(
      `${next.reason}: KEEP ${keep.uses}× ${keep.canonicalName} ← ${next.members
        .filter((m) => m.id !== keep.id)
        .map((m) => `${m.uses}× ${m.canonicalName}`)
        .join("; ")}`,
    );
  }

  const left = await withClient(async (client) => {
    const exercises = await loadUserExercises(client, userId);
    const all = proposeMerges(exercises);
    const blocked = all.filter((p) => !eligible(p));
    const open = all.filter(eligible);
    return {
      exercises: exercises.length,
      remainingTotal: all.length,
      stillEligible: open.length,
      heldByRules: blocked.length,
      sampleHeld: blocked.slice(0, 12).map((p) => ({
        reason: p.reason,
        names: p.members.map((m) => `${m.uses}× ${m.canonicalName}`),
      })),
    };
  });

  console.log(`\nApplied ${applied} merges.`);
  console.log(JSON.stringify(left, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
