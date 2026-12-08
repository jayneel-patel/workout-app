/**
 * Commit notes-text file(s) into Postgres for a user (multi-user ready).
 *
 *   npm run db:commit-notes -- [--user-id UUID] [--dir data-samples] [--file name.txt] [--dry-run]
 *
 * Defaults to the local seed user. Other onboarded users pass their own --user-id.
 */
import fs from "node:fs";
import path from "node:path";
import { closePool } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { commitNotesFile } from "../src/lib/import/commitNotes";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  if (i < 0) return undefined;
  return process.argv[i + 1];
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const dir = path.resolve(argValue("--dir") ?? "data-samples");
  const onlyFile = argValue("--file");
  const dryRun = process.argv.includes("--dry-run");

  if (!fs.existsSync(dir)) {
    console.error(`Directory not found: ${dir}`);
    process.exitCode = 1;
    return;
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => (onlyFile ? f === onlyFile : /^datasheet-\d+\.txt$/.test(f)))
    .sort((a, b) => {
      const na = Number(a.match(/\d+/)?.[0] ?? 0);
      const nb = Number(b.match(/\d+/)?.[0] ?? 0);
      return na - nb || a.localeCompare(b);
    });

  if (files.length === 0) {
    console.error(onlyFile ? `File not found: ${onlyFile}` : `No datasheet-*.txt in ${dir}`);
    process.exitCode = 1;
    return;
  }

  console.log(`\nCommit notes → user ${userId}${dryRun ? " (dry-run)" : ""}`);
  console.log(`Files: ${files.join(", ")}\n`);

  for (const fileName of files) {
    const buffer = fs.readFileSync(path.join(dir, fileName));
    const started = Date.now();
    try {
      const result = await commitNotesFile({ userId, fileName, buffer, dryRun });
      const ms = Date.now() - started;
      console.log(
        `${fileName}: batch=${result.batchId ?? "—"} ` +
          `sessions ${result.sessionsCommitted}/${result.sessionsTotal} committed ` +
          `(held ${result.sessionsHeld}, excluded ${result.sessionsExcluded}); ` +
          `workouts=${result.workoutsCreated} sets=${result.setsCreated} ` +
          `cardio=${result.cardioCreated} exercises+=${result.exercisesCreated} (${ms}ms)`,
      );
      for (const h of result.heldReasons) console.log(`  hold L${h.startLine}: ${h.reason}`);
      for (const e of result.excludedReasons) console.log(`  exclude L${e.startLine}: ${e.reason}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/already imported/i.test(msg)) {
        console.log(`${fileName}: skipped — ${msg}`);
        continue;
      }
      console.error(`${fileName}: FAILED —`, msg);
      process.exitCode = 1;
      break;
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
