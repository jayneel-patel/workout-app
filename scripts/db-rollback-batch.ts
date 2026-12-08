/**
 * Roll back one import batch: delete its observed workouts, keep raw lines, mark rolled_back.
 *
 *   npm run db:rollback-batch -- <batch-uuid>
 */
import { closePool } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { rollbackImportBatch } from "../src/lib/import/commitNotes";

loadProjectEnv();

async function main() {
  const batchId = process.argv[2];
  if (!batchId || !/^[0-9a-f-]{36}$/i.test(batchId)) {
    console.error("Usage: npm run db:rollback-batch -- <batch-uuid>");
    process.exitCode = 1;
    return;
  }
  const result = await rollbackImportBatch(batchId);
  console.log(
    `Batch ${result.batchId} → ${result.status}; workouts deleted: ${result.workoutsDeleted}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
