/**
 * V8: write a side-by-side verification report for a deterministic sample of sessions.
 *   npm run verify:sample                 default seed 20260101
 *   npm run verify:sample -- --seed 7     different (but reproducible) random clean sample
 * Output goes to data-private/verification/ (git-ignored, contains your workout data).
 */
import fs from "node:fs";
import path from "node:path";
import { renderSideBySide } from "../src/lib/validation/sampling";
import { loadSample } from "./sampleBuild";
import { findPre2025Outliers } from "../src/lib/validation/outliers";

const args = process.argv.slice(2);
const seedIdx = args.indexOf("--seed");
const seed = seedIdx >= 0 ? Number(args[seedIdx + 1]) : 20260101;
const dir = path.resolve(args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--seed") ?? "data-samples");

const { files, sample } = loadSample(dir, seed);
const outDir = path.resolve("data-private/verification");
fs.mkdirSync(outDir, { recursive: true });

const byFile = new Map(files.map((f) => [f.fileName, f]));
const body = sample.map((s) => renderSideBySide(byFile.get(s.file)!.sessions[s.index]!, s.reasons)).join("\n---\n\n");
const header = `# Spot-check report\n\nSeed ${seed} · ${sample.length} sessions sampled of ${files.reduce((n, f) => n + f.sessions.length, 0)} · parser ${files[0]?.parserVersion}\n\nCompare each original block to what would be stored. Tick the box only if they agree.\n\n`;
fs.writeFileSync(path.join(outDir, `sample-seed-${seed}.md`), header + body);
fs.writeFileSync(path.join(outDir, `sample-seed-${seed}.json`), JSON.stringify(sample, null, 1));

const outliers = findPre2025Outliers(files);
fs.writeFileSync(path.join(outDir, "exclusions-pre2025.json"), JSON.stringify({ rule: "PRE2025_SHAPE_OUTLIER", cutoffYear: 2025, excluded: outliers.excluded }, null, 1));

const counts: Record<string, number> = {};
for (const s of sample) for (const r of s.reasons) counts[r] = (counts[r] ?? 0) + 1;
console.log(`Sampled ${sample.length} sessions (seed ${seed}).`);
for (const [r, n] of Object.entries(counts).sort()) console.log(`  ${r.padEnd(24)} ${n}`);
console.log(`Pre-2025 outlier sets excluded from cleaned data: ${outliers.excluded.length} (raw text kept; see exclusions-pre2025.json)`);
console.log(`Report: data-private/verification/sample-seed-${seed}.md (git-ignored)`);
