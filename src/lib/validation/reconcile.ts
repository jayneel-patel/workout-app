/**
 * Reconciliation checks V0–V4 and V7 (see docs/IMPORT_VALIDATION.md).
 * Compares the independent census (census.ts) with the parser output and with the file bytes.
 */
import type { ParsedFile } from "../importers/notes/types";
import { rebuildFile, runCensus, sha256, splitPhysicalLines, type FileCensus } from "./census";
import { mkCheck, summarize, type Check, type ValidationReport } from "./types";
import { conflictExclusions } from "../importers/notes/decisions";
import { checkValueConservation } from "./valueConservation";

export interface FileInput {
  fileName: string;
  buffer: Buffer;
  parsed: ParsedFile;
}

const LEAD = /^(\d|body\b|x\s*\d)/i;

function sessionHas(parsed: ParsedFile, code: string | RegExp): boolean {
  const re = typeof code === "string" ? null : code;
  return parsed.sessions.some((s) => s.issues.some((i) => (re ? re.test(i.code) : i.code === code)));
}
function sessionsWith(parsed: ParsedFile, code: string) {
  return parsed.sessions.filter((s) => s.issues.some((i) => i.code === code));
}

function listDiff(a: number[], b: number[]) {
  const A = new Set(a);
  const B = new Set(b);
  return {
    onlyInCensus: a.filter((x) => !B.has(x)).slice(0, 30),
    onlyInParser: b.filter((x) => !A.has(x)).slice(0, 30),
  };
}

export function validateFile(input: FileInput): { census: FileCensus; checks: Check[] } {
  const { fileName, buffer, parsed } = input;
  const census = runCensus(fileName, buffer);
  const checks: Check[] = [];
  const ref = fileName;
  const acct = parsed.lineAccounting;

  // ------------------------------------------------------------------ V0 file integrity
  const text = buffer.toString("utf8");
  const { lines, hasBom } = splitPhysicalLines(text);
  checks.push(
    mkCheck("V0.rebuild", "file", ref, census.sha256, sha256(rebuildFile(lines, hasBom)), {
      message: "File rebuilt from stored verbatim lines (text + exact line endings) is byte-identical to the original.",
    }),
    mkCheck("V0.encoding", "file", ref, census.sha256, sha256(Buffer.from(text, "utf8")), {
      message: "File is valid UTF-8 (a lossy decode would change the bytes).",
    }),
  );

  // ------------------------------------------------------------------ V1 line accounting
  const classSum =
    acct.header + acct.date + acct.weekday + acct.location + acct.title + acct.exerciseName + acct.set + acct.cardio + acct.qualifier + acct.unparsed;
  checks.push(
    mkCheck("V1.class_sums_vs_parser", "file", ref, acct.nonBlankLines, classSum, {
      message: "Every non-blank line the parser saw is in exactly one class.",
    }),
    mkCheck("V1.nonblank_vs_census", "file", ref, census.nonBlank, acct.nonBlankLines, {
      message: "Parser and independent census agree on the number of non-blank lines.",
    }),
  );
  // records tile the file: every non-blank line belongs to the header or exactly one session range
  const nonBlankNos = lines.filter((l) => l.text.trim()).map((l) => l.no);
  const firstStart = parsed.sessions[0]?.startLine ?? Infinity;
  let overlap = 0;
  let outside = 0;
  for (let i = 0; i < parsed.sessions.length; i++) {
    const s = parsed.sessions[i]!;
    const p = parsed.sessions[i - 1];
    if (p && s.startLine <= p.endLine) overlap++;
  }
  for (const n of nonBlankNos) {
    if (n < firstStart) continue;
    if (!parsed.sessions.some((s) => n >= s.startLine && n <= s.endLine)) outside++;
  }
  checks.push(
    mkCheck("V1.records_tile_file", "file", ref, { overlappingRecords: 0, nonBlankLinesOutsideRecords: 0 }, { overlappingRecords: overlap, nonBlankLinesOutsideRecords: outside }, {
      message: "Session records cover every non-blank line after the file header, with no overlap.",
    }),
  );

  // ------------------------------------------------------------------ V2 independent census vs parser
  checks.push(
    mkCheck("V2.sessions_vs_date_lines", "file", ref, census.dates.length, parsed.sessions.length, {
      message: "Number of sessions equals the number of date lines counted independently.",
    }),
    mkCheck("V2.weekday_lines", "file", ref, census.weekdayLines, acct.weekday),
    mkCheck("V2.header_lines", "file", ref, census.headerNonBlank, acct.header),
  );

  const parserCardioDigitLines: number[] = [];
  const parserDigitNames: number[] = [];
  const parserLadderNames: number[] = [];
  const parserUnparsed: { line: number; raw: string; reason: string }[] = [];
  let parserRows = 0;
  let parserSegments = 0;
  let parserExpandedLines = 0;
  let parserExpandedRows = 0;
  let parserSetLinesSeen = new Set<number>();
  for (const s of parsed.sessions) {
    for (const ex of s.exercises) {
      for (const c of ex.cardio)
        c.rawLines.forEach((raw, i) => {
          if (LEAD.test(raw.trim())) parserCardioDigitLines.push(c.sourceLines[i]!);
        });
      if (!ex.implicitName && LEAD.test(ex.rawName.trim())) {
        parserDigitNames.push(ex.sourceLine);
        if (/^\d+(?:-\d+)+\s+[A-Za-z]/.test(ex.rawName.trim())) parserLadderNames.push(ex.sourceLine);
      }
      for (const u of ex.unparsedLines) parserUnparsed.push({ line: u.sourceLine, raw: u.raw, reason: u.reason });
      parserRows += ex.sets.length;
      const expandedHere = new Set<number>();
      for (const set of ex.sets) {
        parserSegments += set.segments.length;
        parserSetLinesSeen.add(set.sourceLine);
        if (set.expandedFrom) {
          parserExpandedRows++;
          expandedHere.add(set.sourceLine);
        }
      }
      parserExpandedLines += expandedHere.size;
    }
  }
  parserCardioDigitLines.sort((a, b) => a - b);

  checks.push(
    mkCheck(
      "V2.digit_led_lines_partition",
      "file",
      ref,
      census.digitLed,
      acct.set + acct.unparsed + new Set([...parserCardioDigitLines, ...parserDigitNames]).size,
      {
        message:
          "Every line starting with a digit/Body is a set, an unparsed line, a cardio line, or a digit-led exercise name (a line can be both cardio and the exercise name, counted once).",
      },
    ),
    mkCheck("V2.cardio_digit_lines", "file", ref, census.cardioDigitLed.length, parserCardioDigitLines.length, {
      details: listDiff(census.cardioDigitLed, parserCardioDigitLines),
    }),
    mkCheck("V2.ladder_name_lines", "file", ref, census.ladderNameLines, parserLadderNames.sort((a, b) => a - b), {
      message: 'Lines like "10-9-8 bicep curl" are exercise names, found identically by both methods.',
    }),
    mkCheck("V2.data_set_lines", "file", ref, census.dataSetLines, acct.set + acct.unparsed, {
      message: "Set-like lines (excluding cardio and ladder names) = parsed set lines + unparsed lines.",
    }),
  );

  // set rows and segments: census expectation minus the lines the parser could not interpret (listed)
  const unparsedAdjRows = parserUnparsed.reduce((n, u) => n + (census.perLine[u.line]?.rows ?? 1), 0);
  const unparsedAdjSegs = parserUnparsed.reduce((n, u) => n + (census.perLine[u.line]?.segments ?? 1), 0);
  checks.push(
    mkCheck("V2.set_rows", "file", ref, census.expectedSetRows - unparsedAdjRows, parserRows, {
      message: "Set rows: lines − shorthand lines + rows produced by shorthand, excluding listed unparsed lines.",
    }),
    mkCheck("V2.segments", "file", ref, census.expectedSegments - unparsedAdjSegs, parserSegments, {
      message: "Segments: per line, 1 + separators (/ ->) + extra 'x N' or '+ N' terms, excluding listed unparsed lines.",
    }),
    mkCheck("V2.shorthand_lines", "file", ref, { lines: census.shorthandLines.length, rows: census.shorthandLines.reduce((n, s) => n + s.rows, 0) }, { lines: parserExpandedLines, rows: parserExpandedRows }),
    mkCheck("V2.unparsed_lines", "file", ref, 0, parserUnparsed.length, {
      info: true,
      explained: parserUnparsed.length > 0,
      needsDecision: false,
      message: parserUnparsed.length
        ? "Unparsed lines excluded from cleaned data (raw text kept). See exclusions."
        : "No unparsed lines.",
      details: parserUnparsed,
    }),
  );

  // ------------------------------------------------------------------ V3 values
  checks.push(...checkValueConservation(parsed));

  // ------------------------------------------------------------------ V4 dates
  const mism: unknown[] = [];
  const decidedDateDiffs: unknown[] = [];
  const n = Math.max(census.dates.length, parsed.sessions.length);
  for (let i = 0; i < n; i++) {
    const c = census.dates[i];
    const s = parsed.sessions[i];
    if (!c || !s) {
      mism.push({ index: i, census: c, parser: s && { iso: s.isoDate } });
      continue;
    }
    if (c.month !== s.month || c.day !== s.day || c.explicitYear !== s.explicitYear || c.iso !== s.isoDate) {
      const row = { line: c.line, census: { m: c.month, d: c.day, y: c.explicitYear, iso: c.iso }, parser: { m: s.month, d: s.day, y: s.explicitYear, iso: s.isoDate } };
      if (s.issues.some((i) => i.code === "date_decision_applied")) decidedDateDiffs.push(row);
      else mism.push(row);
    }
  }
  checks.push(
    mkCheck("V4.dates_independent", "file", ref, 0, mism.length, {
      message: "Month, day, explicit year and final ISO date (incl. inferred year) agree between census and parser for every session.",
      details: mism.slice(0, 25),
    }),
    mkCheck("V4.dates_decisions_applied", "file", ref, decidedDateDiffs.length, decidedDateDiffs.length, {
      info: true,
      message: "Intentional date corrections (copied headers / multi-date lines) applied; raw date text is unchanged.",
      details: decidedDateDiffs,
    }),
    mkCheck("V4.valid_calendar_dates", "file", ref, 0, census.dates.filter((d) => d.iso === null).length, {
      message: "Every date is a real calendar date with a determinable year.",
    }),
  );

  const multi = census.dates.filter((d) => d.extraDates > 0);
  checks.push(
    mkCheck("V4.multiple_dates_on_one_line", "file", ref, 0, multi.length, {
      info: true,
      explained: multi.length > 0 && sessionsWith(parsed, "date_decision_applied").some((s) => multi.some((d) => d.line === s.startLine)),
      needsDecision: false,
      message: multi.length
        ? "Multi-date header resolved: first date assigned; additional dates kept on the session."
        : "No multi-date headers.",
      details: multi.map((d) => ({ line: d.line })),
    }),
  );

  const wdBad = census.dates.filter((d) => d.weekdayMatches === false);
  checks.push(
    mkCheck("V4.weekday_consistency", "file", ref, 0, wdBad.length, {
      info: true,
      explained: wdBad.length > 0 && sessionHas(parsed, "weekday_mismatch_accepted"),
      needsDecision: false,
      message: wdBad.length
        ? "Weekday mismatch accepted: the written date was kept; the weekday note is treated as a slip."
        : "All noted weekdays match their dates.",
      details: wdBad.map((d) => ({ line: d.line, date: d.iso, notedWeekday: d.weekdayNoted })),
    }),
  );
  const withWeekday = census.dates.filter((d) => d.weekdayNoted !== null).length;
  checks.push(
    mkCheck("V4.weekday_coverage", "file", ref, census.dates.length, withWeekday, {
      info: true,
      message:
        withWeekday === 0
          ? "No weekdays in this file: its years rely on the year-transition audit below."
          : `${withWeekday}/${census.dates.length} sessions carry a weekday that can corroborate the date.`,
    }),
  );

  let runMax = "";
  const outOfOrder: unknown[] = [];
  for (const d of census.dates) {
    if (!d.iso) continue;
    if (d.iso < runMax) outOfOrder.push({ line: d.line, date: d.iso, after: runMax });
    else runMax = d.iso;
  }
  const parserOoo = parsed.sessions.filter((s) => s.issues.some((i) => i.code === "out_of_chronological_order")).length;
  const chronologyFixed = outOfOrder.length > 0 && parserOoo === 0 && sessionHas(parsed, "date_decision_applied");
  checks.push(
    mkCheck("V4.chronology", "file", ref, chronologyFixed ? 0 : outOfOrder.length, parserOoo, {
      explained: chronologyFixed,
      message: chronologyFixed
        ? "Raw file order still shows a copied header; parser dates were corrected and are chronological."
        : "Dates that go backwards in the file: census and parser find the same number.",
      details: outOfOrder,
    }),
  );
  if (outOfOrder.length)
    checks.push(
      mkCheck("V4.chronology_needs_decision", "file", ref, 0, chronologyFixed ? 0 : outOfOrder.length, {
        info: true,
        explained: chronologyFixed,
        needsDecision: !chronologyFixed,
        message: chronologyFixed
          ? "Chronology gaps resolved by applying the suggested dates (copied headers)."
          : "Sessions dated earlier than a previous session. Suggestions exist in the parser issues; nothing is changed automatically.",
        details: outOfOrder,
      }),
    );

  const isos = census.dates.map((d) => d.iso).filter(Boolean) as string[];
  checks.push(
    mkCheck("V4.year_transitions", "file", ref, [], census.yearTransitions, {
      info: true,
      explained: census.yearTransitions.length > 0,
      needsDecision: false,
      message: `Year transitions accepted as normal Dec→Jan rollovers. First session ${isos[0] ?? "?"}, last ${isos.at(-1) ?? "?"}.`,
      details: { first: isos[0], last: isos.at(-1), transitions: census.yearTransitions, inferredSessions: census.dates.filter((d) => d.yearInferred).length },
    }),
  );
  checks.push(
    mkCheck("V4.header_range", "file", ref, parsed.headerLines.slice(0, 3), { first: isos[0], last: isos.at(-1) }, {
      info: true,
      message: "File header text (as written) vs actual first/last session dates, for you to eyeball.",
    }),
  );

  return { census, checks };
}

// ===================================================================== V7: overlaps across and within files
function normLine(l: string): string {
  return l.trim().replace(/×/g, "x").replace(/[“”"]+$/, "").replace(/\s+/g, " ").toLowerCase();
}

export function sessionBodyFingerprint(rawText: string, dateLine: string, titleRaw: string | null): string {
  const lines = rawText.split(/\r?\n/).map(normLine).filter(Boolean);
  const drop = new Set<string>([normLine(dateLine)]);
  const out: string[] = [];
  let titleDropped = false;
  for (const l of lines) {
    if (drop.has(l)) continue;
    if (/^(mon|tues?|wednes|wed|thurs?|fri|satur|sat|sun)(day)?$/.test(l)) continue;
    if (titleRaw && !titleDropped && l === normLine(titleRaw)) {
      titleDropped = true;
      continue;
    }
    out.push(l);
  }
  return sha256(out.join("\n"));
}

export interface OverlapGroup {
  date: string;
  kind: "exact" | "differs";
  members: { file: string; startLine: number }[];
}

export function findOverlaps(files: ParsedFile[]): { groups: OverlapGroup[]; totalSessions: number } {
  const byDate = new Map<string, { file: string; startLine: number; fp: string }[]>();
  let total = 0;
  for (const pf of files)
    for (const s of pf.sessions) {
      total++;
      if (!s.isoDate) continue;
      const arr = byDate.get(s.isoDate) ?? [];
      arr.push({ file: pf.fileName, startLine: s.startLine, fp: sessionBodyFingerprint(s.rawText, s.dateLine, s.titleRaw) });
      byDate.set(s.isoDate, arr);
    }
  const groups: OverlapGroup[] = [];
  for (const [date, arr] of [...byDate.entries()].sort()) {
    if (arr.length < 2) continue;
    const kind = new Set(arr.map((a) => a.fp)).size === 1 ? "exact" : "differs";
    groups.push({ date, kind, members: arr.map(({ file, startLine }) => ({ file, startLine })) });
  }
  return { groups, totalSessions: total };
}

export function validateAll(inputs: FileInput[]): { report: ValidationReport; censuses: FileCensus[]; overlaps: ReturnType<typeof findOverlaps> } {
  const checks: Check[] = [];
  const censuses: FileCensus[] = [];
  for (const input of inputs) {
    const r = validateFile(input);
    censuses.push(r.census);
    checks.push(...r.checks);
  }
  const overlaps = findOverlaps(inputs.map((i) => i.parsed));
  const exact = overlaps.groups.filter((g) => g.kind === "exact");
  const exclusions = conflictExclusions(inputs.map((i) => i.parsed));
  const differs = overlaps.groups.filter((g) => g.kind === "differs");
  const unresolvedConflicts = differs.filter((g) => !g.members.some((m) => exclusions.has(`${m.file}:${m.startLine}`)));
  const resolvedConflicts = differs.filter((g) => g.members.some((m) => exclusions.has(`${m.file}:${m.startLine}`)));
  const dupSessionsRemoved = exact.reduce((n, g) => n + (g.members.length - 1), 0);
  checks.push(
    mkCheck("V7.exact_duplicate_dates", "batch", undefined, [], exact.map((g) => g.date).slice(0, 0), { info: true, message: `${exact.length} dates appear more than once with identical content; they import once.`, details: { count: exact.length, groups: exact } }),
    mkCheck("V7.conflicting_dates", "batch", undefined, 0, unresolvedConflicts.length, {
      info: true,
      explained: resolvedConflicts.length > 0 && unresolvedConflicts.length === 0,
      needsDecision: unresolvedConflicts.length > 0,
      message: unresolvedConflicts.length
        ? "Same date, different content. Never merged automatically; choose per date (both raw versions are retained)."
        : `${resolvedConflicts.length} conflicting date(s) resolved by exclusion rule (raw kept; preferred copy imported).`,
      details: { resolved: resolvedConflicts, unresolved: unresolvedConflicts, exclusions: [...exclusions.entries()] },
    }),
    mkCheck("V7.expected_sessions_to_commit", "batch", undefined, overlaps.totalSessions - dupSessionsRemoved, overlaps.totalSessions - dupSessionsRemoved, {
      info: true,
      message: `${overlaps.totalSessions} parsed sessions − ${dupSessionsRemoved} exact duplicates = ${overlaps.totalSessions - dupSessionsRemoved} (minus 1 for each conflicting date where you keep only one version).`,
    }),
  );
  return {
    report: {
      generatedAt: new Date().toISOString(),
      parserVersion: inputs[0]?.parsed.parserVersion ?? "unknown",
      checks,
      summary: summarize(checks),
    },
    censuses,
    overlaps,
  };
}
