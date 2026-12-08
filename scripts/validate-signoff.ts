/**
 * Persist V6 DB read-back into validation_runs/checks, then optionally
 * record validation_signoffs for all committed batches.
 *
 *   npm run validate:signoff                 # persist V6 only
 *   npm run validate:signoff -- --sign       # persist + accept (requires V6 pass)
 *   npm run validate:signoff -- --sign --verdict accepted_with_exceptions --exceptions "…"
 *   npm run validate:signoff -- --dry-run
 */
import fs from "node:fs";
import path from "node:path";
import { closePool, withClient, withTransaction } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { runDbReadback } from "../src/lib/validation/dbReadback";
import {
  loadSampledSessionKeys,
  persistDbReadbackRuns,
  resolveSampledRecordIds,
  signOffCommittedBatches,
  type SignoffVerdict,
} from "../src/lib/validation/signoff";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const samplesDir = path.resolve(argValue("--dir") ?? "data-samples");
  const dryRun = process.argv.includes("--dry-run");
  const doSign = process.argv.includes("--sign");
  const verdict = (argValue("--verdict") ?? "accepted") as SignoffVerdict;
  const exceptions = argValue("--exceptions");
  const seed = Number(argValue("--seed") ?? "20260101");

  if (!["accepted", "accepted_with_exceptions", "rejected"].includes(verdict)) {
    throw new Error(`Invalid --verdict ${verdict}`);
  }

  const report = await withClient((client) => runDbReadback(client, { userId, samplesDir }));
  const failed = report.checks.filter((c) => c.status === "fail");

  console.log(
    `V6: ${report.summary.pass} pass · ${report.summary.fail} fail · ${report.summary.explained} explained (parser ${report.parserVersion})`,
  );

  const outDir = path.resolve("data-private/verification");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "v6-db-readback.json"), JSON.stringify(report, null, 2) + "\n");

  const { keys, review } = loadSampledSessionKeys(outDir, seed);
  console.log(`V8 sample reviews loaded: ${keys.length} session keys (seed ${seed})`);

  if (dryRun) {
    console.log(
      JSON.stringify(
        { dryRun: true, wouldSign: doSign, verdict, failed: failed.length, sampleKeys: keys.length },
        null,
        2,
      ),
    );
    if (failed.length) process.exitCode = 1;
    return;
  }

  if (failed.length) {
    console.error("V6 has failures — refusing to persist as passed / sign off.");
    process.exitCode = 1;
    return;
  }

  const result = await withTransaction(async (client) => {
    const persisted = await persistDbReadbackRuns(client, userId, report);
    let signoff: { signed: number; batchIds: string[] } | null = null;
    if (doSign) {
      const sampledRecordIds = await resolveSampledRecordIds(client, userId, keys);
      console.log(`Resolved ${sampledRecordIds.length}/${keys.length} sampled raw_import_records`);
      signoff = await signOffCommittedBatches(client, {
        userId,
        verdict,
        exceptions,
        sampledRecordIds,
        requirePassed: true,
      });
    }
    return { persisted, signoff, reviewParser: review?.parserVersion ?? null };
  });

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
