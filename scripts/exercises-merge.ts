/**
 * Apply an approved exercise merge.
 *
 *   npm run exercises:merge -- --keep <uuid> --merge <uuid>[,<uuid>...] [--reason "..."]
 */
import { closePool, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { mergeExercises } from "../src/lib/exercises/mergeExercises";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const keep = argValue("--keep");
  const merge = argValue("--merge");
  const reason = argValue("--reason") ?? "User-approved exercise merge from propose CLI";

  if (!keep || !merge) {
    console.error("Usage: npm run exercises:merge -- --keep <uuid> --merge <uuid>[,<uuid>...]");
    process.exitCode = 1;
    return;
  }

  const mergeIds = merge.split(",").map((s) => s.trim()).filter(Boolean);
  const result = await withTransaction((client) => mergeExercises(client, userId, keep, mergeIds, reason));
  console.log(
    `Merged ${result.mergedIds.length} → ${result.keepId}: moved ${result.workoutExercisesMoved} workout_exercises, ${result.aliasesMoved} aliases`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
