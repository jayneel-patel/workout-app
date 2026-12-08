/**
 * V6 database read-back against committed imports.
 *
 *   npm run validate:db
 *   npm run validate:db -- --user-id <uuid> --dir data-samples
 */
import fs from "node:fs";
import path from "node:path";
import { closePool, withClient } from "../src/lib/db/client";
import { loadProjectEnv } from "../src/lib/db/env";
import { LOCAL_SEED_USER_ID } from "../src/lib/db/seed";
import { runDbReadback } from "../src/lib/validation/dbReadback";

loadProjectEnv();

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const userId = argValue("--user-id") ?? LOCAL_SEED_USER_ID;
  const samplesDir = path.resolve(argValue("--dir") ?? "data-samples");

  const report = await withClient((client) => runDbReadback(client, { userId, samplesDir }));

  const icon = { pass: "✓ PASS     ", fail: "✗ FAIL     ", explained: "~ EXPLAINED", info: "i INFO     " } as const;
  console.log(`\n=== V6 DB read-back (parser ${report.parserVersion}) — user ${userId} ===\n`);

  for (const c of report.checks) {
    if (c.status === "info") continue;
    const brief =
      c.status === "pass"
        ? ""
        : `  expected ${JSON.stringify(c.expected)?.slice(0, 60)} · actual ${JSON.stringify(c.actual)?.slice(0, 60)}`;
    console.log(`${icon[c.status]} ${c.code.padEnd(36)} ${(c.scopeRef ?? "").slice(0, 22).padEnd(22)}${brief}`);
  }

  const failed = report.checks.filter((c) => c.status === "fail");
  console.log(
    `\nSummary: ${report.summary.pass} passed · ${report.summary.fail} failed · ${report.summary.explained} explained`,
  );

  if (failed.length) {
    console.log("\n--- FAILURES ---");
    for (const f of failed.slice(0, 15)) {
      console.log(`\n${f.code} [${f.scopeRef}]`);
      if (f.message) console.log(`  ${f.message}`);
      console.log(`  expected=${JSON.stringify(f.expected)} actual=${JSON.stringify(f.actual)}`);
      if (f.details) console.log(`  details=${JSON.stringify(f.details).slice(0, 800)}`);
    }
  }

  const outDir = path.resolve("data-private/verification");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "v6-db-readback.json");
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n");
  console.log(`\nReport: ${path.relative(process.cwd(), outPath)}`);

  if (failed.length) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closePool());
