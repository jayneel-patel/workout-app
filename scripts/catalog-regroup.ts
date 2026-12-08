/**
 * Collapse equipment/angle/attachment spellings into base exercises + attribute variants.
 *
 *   npm run catalog:regroup
 */
import { closePool, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { rebuildMilestones } from "../src/lib/analytics/rebuild";
import { classifyMuscles } from "../src/lib/catalog/classifyMuscles";
import { regroupExercisesByBase } from "../src/lib/catalog/regroup";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const result = await withTransaction(async (client) => {
    // Clear milestone variant FKs before variant deletes during regroup
    await client.query(`DELETE FROM progress_milestones WHERE user_id = $1::uuid`, [userId]);
    const regroup = await regroupExercisesByBase(client, userId);
    const muscles = await classifyMuscles(client, userId);
    const milestones = await rebuildMilestones(client, userId);
    return { regroup, muscles, milestones };
  });
  console.log(JSON.stringify({ userId, ...result }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
