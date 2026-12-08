/**
 * Golden baseline: frozen per-file facts about the source files and what the importer produces from them.
 * Committed to git, so it contains ONLY hashes and counts — no workout values or exercise names.
 * (Weight/rep histograms stay in git-ignored data-private/.)
 */
import type { FileCensus } from "./census";
import type { FileInput, findOverlaps } from "./reconcile";

export interface FileBaseline {
  sha256: string;
  bytes: number;
  lines: number;
  nonBlankLines: number;
  sessions: number;
  exerciseBlocks: number;
  setLines: number;
  setRows: number;
  segments: number;
  cardioEntries: number;
  unparsedLines: number;
  unresolvedExtraSegments: number;
  unresolvedChainSegments: number;
  firstDate: string | null;
  lastDate: string | null;
}

export interface Baseline {
  parserVersion: string;
  files: Record<string, FileBaseline>;
  totals: Omit<FileBaseline, "sha256" | "firstDate" | "lastDate">;
  overlaps: { exactDuplicateDates: number; conflictingDates: number; expectedSessionsAfterExactDedupe: number };
}

export function buildBaseline(
  inputs: FileInput[],
  censuses: FileCensus[],
  overlaps: ReturnType<typeof findOverlaps>,
  parserVersion: string,
): Baseline {
  const files: Record<string, FileBaseline> = {};
  for (const input of inputs) {
    const c = censuses.find((x) => x.fileName === input.fileName)!;
    const f: FileBaseline = {
      sha256: c.sha256,
      bytes: c.bytes,
      lines: c.lineCount,
      nonBlankLines: c.nonBlank,
      sessions: input.parsed.sessions.length,
      exerciseBlocks: 0,
      setLines: input.parsed.lineAccounting.set,
      setRows: 0,
      segments: 0,
      cardioEntries: 0,
      unparsedLines: input.parsed.lineAccounting.unparsed,
      unresolvedExtraSegments: 0,
      unresolvedChainSegments: 0,
      firstDate: null,
      lastDate: null,
    };
    const dates = input.parsed.sessions.map((s) => s.isoDate).filter(Boolean) as string[];
    f.firstDate = dates[0] ?? null;
    f.lastDate = dates.at(-1) ?? null;
    for (const s of input.parsed.sessions)
      for (const e of s.exercises) {
        f.exerciseBlocks++;
        f.cardioEntries += e.cardio.length;
        f.setRows += e.sets.length;
        for (const set of e.sets)
          for (const g of set.segments) {
            f.segments++;
            if (g.kind === "unresolved_extra") f.unresolvedExtraSegments++;
            if (g.kind === "unresolved_chain") f.unresolvedChainSegments++;
          }
      }
    files[input.fileName] = f;
  }
  const totals = {
    bytes: 0, lines: 0, nonBlankLines: 0, sessions: 0, exerciseBlocks: 0, setLines: 0, setRows: 0, segments: 0,
    cardioEntries: 0, unparsedLines: 0, unresolvedExtraSegments: 0, unresolvedChainSegments: 0,
  };
  for (const f of Object.values(files)) for (const k of Object.keys(totals) as (keyof typeof totals)[]) totals[k] += f[k];
  const exact = overlaps.groups.filter((g) => g.kind === "exact");
  const dupRemoved = exact.reduce((n, g) => n + g.members.length - 1, 0);
  return {
    parserVersion,
    files,
    totals,
    overlaps: {
      exactDuplicateDates: exact.length,
      conflictingDates: overlaps.groups.filter((g) => g.kind === "differs").length,
      expectedSessionsAfterExactDedupe: overlaps.totalSessions - dupRemoved,
    },
  };
}

export function compareBaseline(expected: Baseline, actual: Baseline): string[] {
  const diffs: string[] = [];
  const cmp = (path: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`${path}: baseline ${JSON.stringify(a)} ≠ now ${JSON.stringify(b)}`);
  };
  cmp("files (names)", Object.keys(expected.files).sort(), Object.keys(actual.files).sort());
  for (const name of Object.keys(expected.files)) {
    const e = expected.files[name]!;
    const a = actual.files[name];
    if (!a) continue;
    for (const k of Object.keys(e) as (keyof FileBaseline)[]) cmp(`${name}.${k}`, e[k], a[k]);
  }
  for (const k of Object.keys(expected.totals) as (keyof Baseline["totals"])[]) cmp(`totals.${k}`, expected.totals[k], actual.totals[k]);
  cmp("overlaps", expected.overlaps, actual.overlaps);
  return diffs;
}
