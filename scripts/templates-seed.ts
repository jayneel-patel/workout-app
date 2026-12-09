/**
 * Seed workout templates from recent history.
 *   npm run templates:seed
 *   npm run templates:seed -- --user-id <uuid>
 */
import { withClient } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { seedTemplatesFromHistory } from "../src/lib/templates/seedFromHistory";

loadProjectEnv();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const userId = arg("--user-id") ?? LOCAL_SEED_USER_ID;

const result = await withClient((client) => seedTemplatesFromHistory(client, userId));
console.log(JSON.stringify(result, null, 2));
