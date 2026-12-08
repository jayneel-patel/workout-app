import fs from "node:fs";
import path from "node:path";
import { parseNotesFile } from "../src/lib/importers/notes";
import type { ParsedFile } from "../src/lib/importers/notes/types";
import { findOverlaps } from "../src/lib/validation/reconcile";
import { selectSample, type SampledSession } from "../src/lib/validation/sampling";

export function loadSample(dir: string, seed: number): { files: ParsedFile[]; sample: SampledSession[] } {
  const names = fs
    .readdirSync(dir)
    .filter((f) => /^datasheet-\d+\.txt$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
  const files = names.map((n) => parseNotesFile(n, fs.readFileSync(path.join(dir, n), "utf8")));
  const overlaps = findOverlaps(files);
  const dup = new Set(overlaps.groups.filter((g) => g.kind === "exact").map((g) => g.date));
  const conf = new Set(overlaps.groups.filter((g) => g.kind === "differs").map((g) => g.date));
  return { files, sample: selectSample(files, { seed, duplicateDates: dup, conflictingDates: conf }) };
}
