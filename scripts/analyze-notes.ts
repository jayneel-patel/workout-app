/**
 * Dry-run analysis of the plain-text workout notes. Writes NOTHING to a database.
 *
 * Usage: npm run import:analyze -- [dir]   (default: ./data-samples)
 * Output: a console report, and a detailed JSON dump in ./data-private/ (git-ignored).
 */
import fs from "node:fs";
import path from "node:path";
import { parseNotesFile } from "../src/lib/importers/notes";
import type { ParsedFile, ParsedSession } from "../src/lib/importers/notes";

const dir = path.resolve(process.argv[2] ?? "data-samples");
const files = fs
  .readdirSync(dir)
  .filter((f) => /^datasheet-\d+\.txt$/.test(f))
  .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

const parsed: ParsedFile[] = files.map((f) => parseNotesFile(f, fs.readFileSync(path.join(dir, f), "utf8")));

const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

console.log(`\n=== Notes import dry-run: ${files.length} files in ${dir} ===\n`);

const issueCounts = new Map<string, number>();
const segmentKinds = new Map<string, number>();
const unparsed: string[] = [];
const nameData: string[] = [];
const noSets: string[] = [];
const names = new Map<string, number>();

for (const pf of parsed) {
  const a = pf.lineAccounting;
  const accounted =
    a.header + a.date + a.weekday + a.location + a.title + a.exerciseName + a.set + a.cardio + a.qualifier + a.unparsed;
  const implicit = pf.sessions.reduce((n, s) => n + s.exercises.filter((e) => e.implicitName).length, 0);
  const dates = pf.sessions.map((s) => s.isoDate).filter(Boolean) as string[];
  console.log(
    `${pf.fileName}: ${pf.sessions.length} sessions, ${dates[0] ?? "?"} → ${dates.at(-1) ?? "?"}, ` +
      `non-blank lines ${a.nonBlankLines}, accounted ${accounted}${accounted === a.nonBlankLines ? " ✓" : " ✗ MISMATCH"}` +
      (implicit ? ` (implicit exercises: ${implicit})` : ""),
  );
  for (const s of pf.sessions) {
    for (const i of s.issues) bump(issueCounts, `session:${i.severity}:${i.code}`);
    for (const ex of s.exercises) {
      bump(names, ex.baseName.toLowerCase());
      for (const i of ex.issues) bump(issueCounts, `exercise:${i.severity}:${i.code}`);
      if (ex.issues.some((i) => i.code === "name_contains_set_data")) nameData.push(`${pf.fileName}:${ex.sourceLine}: ${ex.rawName}`);
      if (ex.sets.length === 0 && ex.cardio.length === 0 && !ex.implicitName) noSets.push(`${pf.fileName}:${ex.sourceLine}: ${ex.rawName}`);
      for (const u of ex.unparsedLines) unparsed.push(`${pf.fileName}:${u.sourceLine}: [${ex.baseName}] ${u.raw}   ← ${u.reason}`);
      for (const set of ex.sets) {
        for (const i of set.issues) bump(issueCounts, `set:${i.severity}:${i.code}`);
        for (const seg of set.segments) bump(segmentKinds, seg.kind);
      }
    }
  }
}

const totals = parsed.reduce(
  (t, pf) => {
    for (const s of pf.sessions) {
      t.sessions++;
      for (const ex of s.exercises) {
        t.exercises++;
        t.sets += ex.sets.length;
        t.cardio += ex.cardio.length;
        t.unparsed += ex.unparsedLines.length;
      }
    }
    return t;
  },
  { sessions: 0, exercises: 0, sets: 0, cardio: 0, unparsed: 0 },
);
console.log("\nTotals:", totals, `distinct exercise names (case-insensitive): ${names.size}`);
console.log("\nSegment kinds:", Object.fromEntries(segmentKinds));
console.log("\nIssue counts:");
for (const [k, v] of [...issueCounts.entries()].sort()) console.log(`  ${String(v).padStart(5)}  ${k}`);

console.log(`\nUnparsed set-like lines (${unparsed.length}) — kept verbatim, need your review:`);
unparsed.forEach((u) => console.log("  " + u));
console.log(`\nExercise names that contain set data (${nameData.length}):`);
nameData.forEach((u) => console.log("  " + u));

// --- Cross-file overlap detection (exact content match on date + body text) ---
const norm = (s: ParsedSession) =>
  s.rawText
    .split("\n")
    .slice(1)
    .map((l) => l.trim().toLowerCase())
    .filter(Boolean)
    .filter((l) => !/^(mon|tues|wednes|thurs|fri|satur|sun)day\b/.test(l))
    .join("|");
const byDate = new Map<string, { file: string; s: ParsedSession }[]>();
for (const pf of parsed) for (const s of pf.sessions) if (s.isoDate) {
  const arr = byDate.get(s.isoDate) ?? [];
  arr.push({ file: pf.fileName, s });
  byDate.set(s.isoDate, arr);
}
let exact = 0;
const conflicts: string[] = [];
const sameFileDup: string[] = [];
for (const [date, arr] of byDate) {
  if (arr.length < 2) continue;
  const files = new Set(arr.map((a) => a.file));
  if (files.size < arr.length) sameFileDup.push(`${date}: ${arr.map((a) => `${a.file}:${a.s.startLine}`).join(", ")}`);
  const sigs = new Set(arr.map((a) => norm(a.s)));
  if (sigs.size === 1) exact++;
  else conflicts.push(`${date}: ${arr.map((a) => `${a.file}:${a.s.startLine}`).join(" vs ")}`);
}
console.log(`\nDates present in more than one place: exact-content duplicates ${exact}, differing ${conflicts.length}, repeated within one file ${sameFileDup.length}`);
conflicts.forEach((c) => console.log("  DIFFERS  " + c));
sameFileDup.forEach((c) => console.log("  SAME FILE  " + c));

const warn = parsed.flatMap((pf) =>
  pf.sessions.flatMap((s) =>
    s.issues.filter((i) => i.severity !== "info" && i.code !== "year_inferred").map((i) => `${pf.fileName}:${s.startLine} (${s.dateLine}): [${i.code}] ${i.message}`),
  ),
);
console.log(`\nSession-level warnings/errors (${warn.length}):`);
warn.slice(0, 80).forEach((w) => console.log("  " + w));
if (warn.length > 80) console.log(`  ... ${warn.length - 80} more (see JSON dump)`);

console.log(`\nExercise blocks with no sets (${noSets.length}); first 40:`);
noSets.slice(0, 40).forEach((n) => console.log("  " + n));

const outDir = path.resolve("data-private");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "parsed-notes.json"), JSON.stringify(parsed, null, 1));
fs.writeFileSync(
  path.join(outDir, "exercise-names.txt"),
  [...names.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${c}\t${n}`).join("\n"),
);
console.log(`\nDetailed dump written to ${path.relative(process.cwd(), outDir)}/ (git-ignored)`);
