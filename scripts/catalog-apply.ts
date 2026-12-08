/**
 * Upsert gyms from location_raw + exercise_variants from MAG/qualifiers,
 * then link workouts.gym_id and workout_exercises.variant_id.
 *
 *   npm run catalog:apply
 *   npm run catalog:apply -- --dry-run
 */
import { closePool, withClient, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { assignWorkoutGyms } from "../src/lib/catalog/gyms";
import { applyVariantsFromImports } from "../src/lib/catalog/variants";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const dryRun = process.argv.includes("--dry-run");

  if (dryRun) {
    const preview = await withClient(async (client) => {
      const { rows: locs } = await client.query<{ loc: string; n: string }>(
        `SELECT unnest(location_raw) AS loc, count(*)::text AS n
         FROM workouts
         WHERE user_id = $1::uuid AND location_raw IS NOT NULL
         GROUP BY 1 ORDER BY count(*) DESC`,
        [userId],
      );
      const { rows: quals } = await client.query<{ q: string; n: string }>(
        `SELECT q, count(*)::text AS n
         FROM workout_exercises we
         JOIN workouts w ON w.id = we.workout_id
         , unnest(we.qualifiers) AS q
         WHERE w.user_id = $1::uuid
         GROUP BY 1 ORDER BY count(*) DESC LIMIT 20`,
        [userId],
      );
      return { locs, quals };
    });
    console.log(JSON.stringify({ dryRun: true, userId, ...preview }, null, 2));
    return;
  }

  const result = await withTransaction(async (client) => {
    const gyms = await assignWorkoutGyms(client, userId);
    const variants = await applyVariantsFromImports(client, userId);
    return { gyms, variants };
  });

  console.log(JSON.stringify({ userId, ...result }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
