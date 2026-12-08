/**
 * Resolve leftover proposals with judgment rules until none remain mergeable.
 *
 *   npx tsx scripts/exercises-judge-resolve.ts
 */
import { closePool, withClient, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { judgePair } from "../src/lib/exercises/judgment";
import { pickCanonicalKeep } from "../src/lib/exercises/mergeRules";
import { mergeExercises } from "../src/lib/exercises/mergeExercises";
import { loadUserExercises, proposeMerges } from "../src/lib/exercises/proposeMerges";

loadProjectEnv();

async function main() {
  const userId = LOCAL_SEED_USER_ID;
  let applied = 0;
  const kept: string[] = [];

  for (let guard = 0; guard < 400; guard++) {
    const proposals = await withClient(async (client) => {
      const exercises = await loadUserExercises(client, userId);
      return proposeMerges(exercises);
    });

    const mergeable = proposals.filter((p) => {
      const names = p.members.map((m) => m.canonicalName);
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          if (judgePair(names[i]!, names[j]!) !== "merge") return false;
        }
      }
      return true;
    });

    if (!mergeable.length) {
      for (const p of proposals.slice(0, 30)) {
        kept.push(p.members.map((m) => `${m.uses}× ${m.canonicalName}`).join(" ≠ "));
      }
      console.log(`\nDone. Applied ${applied}. Remaining proposals: ${proposals.length} (intentionally separate)`);
      console.log("Examples kept separate:");
      for (const k of kept.slice(0, 25)) console.log("  KEEP", k);
      break;
    }

    const next = mergeable[0]!;
    const keep = pickCanonicalKeep(next.members);
    const losers = next.members.filter((m) => m.id !== keep.id).map((m) => m.id);
    await withTransaction((client) =>
      mergeExercises(
        client,
        userId,
        keep.id,
        losers,
        `Judgment merge → most-used "${keep.canonicalName}"`,
      ),
    );
    applied += 1;
    console.log(
      `MERGE → ${keep.uses}× ${keep.canonicalName}  ←  ${next.members
        .filter((m) => m.id !== keep.id)
        .map((m) => `${m.uses}× ${m.canonicalName}`)
        .join("; ")}`,
    );
  }

  const summary = await withClient(async (client) => {
    const ex = await loadUserExercises(client, userId);
    return {
      exercises: ex.length,
      leftover: proposeMerges(ex).length,
      top: ex.slice(0, 12).map((e) => `${e.uses}× ${e.canonicalName}`),
    };
  });
  console.log(JSON.stringify(summary, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
