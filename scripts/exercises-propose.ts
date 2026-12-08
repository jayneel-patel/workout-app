/**
 * List proposed exercise merges for a user (does not write).
 *
 *   npm run exercises:propose
 *   npm run exercises:propose -- --user-id <uuid> --min-confidence medium
 */
import { closePool, withClient } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { loadUserExercises, proposeMerges } from "../src/lib/exercises/proposeMerges";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const min = (argValue("--min-confidence") ?? "low") as "high" | "medium" | "low";
  const rank = { high: 0, medium: 1, low: 2 };

  const proposals = await withClient(async (client) => {
    const exercises = await loadUserExercises(client, userId);
    return proposeMerges(exercises);
  });

  const filtered = proposals.filter((p) => rank[p.confidence] <= rank[min]);
  console.log(`\nExercise merge proposals for ${userId}`);
  console.log(`Showing ${filtered.length} / ${proposals.length} (min confidence: ${min})\n`);

  for (const [i, p] of filtered.entries()) {
    console.log(`#${i + 1}  [${p.confidence}/${p.reason}]  keep=${p.keepId.slice(0, 8)}…  ${p.note}`);
    for (const m of p.members) {
      const mark = m.id === p.keepId ? "*" : " ";
      console.log(`  ${mark} ${m.uses.toString().padStart(4)} uses  ${m.canonicalName}  (${m.id})`);
    }
    console.log(
      `  merge: npm run exercises:merge -- --keep ${p.keepId} --merge ${p.memberIds.filter((id) => id !== p.keepId).join(",")}`,
    );
    console.log();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
