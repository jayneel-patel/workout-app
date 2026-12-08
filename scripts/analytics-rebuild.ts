/**
 * Backfill weight units / strength eligibility, then rebuild progress_milestones.
 *
 *   npm run analytics:rebuild
 */
import { closePool, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { rebuildAnalytics } from "../src/lib/analytics/rebuild";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const result = await withTransaction((client) => rebuildAnalytics(client, userId));
  console.log(JSON.stringify({ userId, ...result }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
