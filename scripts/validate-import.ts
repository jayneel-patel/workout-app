/**
 * Validate the plain-text notes imports (V0–V4, V7) — no database required.
 *
 *   npm run validate:import                 verify against tests/golden/baseline.json (if present)
 *   npm run validate:import -- --write-baseline   freeze current counts as the golden baseline
 *   npm run validate:import -- <dir>        use another folder (default ./data-samples)
 *
 * Exit code 1 if any check FAILS or the baseline differs.
 */
import fs from "node:fs";
import path from "node:path";
import { parseNotesFile } from "../src/lib/importers/notes";
import { validateAll, type FileInput } from "../src/lib/validation/reconcile";
import { buildBaseline, compareBaseline } from "../src/lib/validation/baseline";

const args = process.argv.slice(2);
const writeBaseline = args.includes("--write-baseline");
const dir = path.resolve(args.find((a) => !a.startsWith("--")) ?? "data-samples");
const baselinePath = path.resolve("tests/golden/baseline.json");

const names = fs
  .readdirSync(dir)
  .filter((f) => /^datasheet-\d+\.txt$/.test(f))
  .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

const inputs: FileInput[] = names.map((fileName) => {
  const buffer = fs.readFileSync(path.join(dir, fileName));
  return { fileName, buffer, parsed: parseNotesFile(fileName, buffer.toString("utf8")) };
});

const { report, censuses, overlaps } = validateAll(inputs);
const icon = { pass: "✓ PASS     ", fail: "✗ FAIL     ", explained: "~ EXPLAINED", info: "i INFO     " } as const;

console.log(`\n=== Import validation (parser ${report.parserVersion}) — ${inputs.length} files ===\n`);
for (const c of report.checks) {
  if (c.status === "info" && !c.needsDecision) continue; // keep the console focused; full list is in the JSON report
  const exp = JSON.stringify(c.expected);
  const act = JSON.stringify(c.actual);
  const brief = c.status === "pass" ? "" : `  expected ${exp?.slice(0, 80)} · actual ${act?.slice(0, 80)}`;
  console.log(`${icon[c.status]} ${c.code.padEnd(34)} ${(c.scopeRef ?? "batch").padEnd(16)}${brief}`);
}

const failed = report.checks.filter((c) => c.status === "fail");
console.log(`\nSummary: ${report.summary.pass} passed · ${report.summary.fail} failed · ${report.summary.explained} explained · ${report.summary.info} informational`);

if (failed.length) {
  console.log("\n--- FAILURES (first details) ---");
  for (const f of failed.slice(0, 12)) {
    console.log(`\n${f.code} [${f.scopeRef}] expected=${JSON.stringify(f.expected)} actual=${JSON.stringify(f.actual)}`);
    console.log(JSON.stringify(f.details, null, 1)?.slice(0, 1500));
  }
}

const decisions = report.checks.filter((c) => c.needsDecision && c.status !== "pass");
console.log(`\n--- Items that need YOUR decision (${decisions.length}) ---`);
for (const d of decisions) console.log(`  • ${d.code} [${d.scopeRef ?? "batch"}]: ${d.message}`);

console.log(
  `\nOverlaps: ${overlaps.groups.filter((g) => g.kind === "exact").length} exact-duplicate dates, ${overlaps.groups.filter((g) => g.kind === "differs").length} conflicting dates.`,
);

// ---- baseline
const baseline = buildBaseline(inputs, censuses, overlaps, report.parserVersion);
let baselineOk = true;
if (writeBaseline) {
  if (failed.length) {
    console.log("\nRefusing to write a baseline while checks are failing.");
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(baselinePath), { recursive: true });
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2) + "\n");
  console.log(`\nBaseline written: ${path.relative(process.cwd(), baselinePath)}`);
} else if (fs.existsSync(baselinePath)) {
  const diffs = compareBaseline(JSON.parse(fs.readFileSync(baselinePath, "utf8")), baseline);
  baselineOk = diffs.length === 0;
  console.log(`\nGolden baseline: ${baselineOk ? "✓ identical" : `✗ ${diffs.length} difference(s)`}`);
  diffs.slice(0, 40).forEach((d) => console.log("  " + d));
} else {
  console.log("\nNo golden baseline yet (run with --write-baseline once checks pass).");
}

// ---- full report (never committed)
const outDir = path.resolve("data-private");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "validation-report.json"), JSON.stringify({ report, histograms: Object.fromEntries(censuses.map((c) => [c.fileName, c.tokenHistogram])), overlaps }, null, 1));
console.log(`Full report: data-private/validation-report.json (git-ignored)`);

process.exit(failed.length || !baselineOk ? 1 : 0);
