/**
 * INDEPENDENT CENSUS of a plain-text workout log.
 *
 * IMPORTANT: this module must NOT import anything from src/lib/importers. It deliberately uses its
 * own, simpler rules so that agreement with the parser is real evidence (two independent methods),
 * not a program agreeing with itself. See docs/IMPORT_VALIDATION.md (V0–V4).
 */
import { createHash } from "node:crypto";

export interface RawLine {
  no: number; // 1-based
  text: string; // verbatim, untrimmed, without terminator
  ending: "lf" | "crlf" | "cr" | "none";
}

export function sha256(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Splits into physical lines, preserving the exact line ending of each (and the BOM). */
export function splitPhysicalLines(text: string): { lines: RawLine[]; hasBom: boolean } {
  const hasBom = text.charCodeAt(0) === 0xfeff;
  const body = hasBom ? text.slice(1) : text;
  const lines: RawLine[] = [];
  const re = /\r\n|\n|\r/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    lines.push({
      no: lines.length + 1,
      text: body.slice(last, m.index),
      ending: m[0] === "\r\n" ? "crlf" : m[0] === "\n" ? "lf" : "cr",
    });
    last = m.index + m[0].length;
  }
  if (last < body.length) lines.push({ no: lines.length + 1, text: body.slice(last), ending: "none" });
  return { lines, hasBom };
}

export function rebuildFile(lines: RawLine[], hasBom: boolean): Buffer {
  const term = { lf: "\n", crlf: "\r\n", cr: "\r", none: "" } as const;
  return Buffer.from((hasBom ? "\ufeff" : "") + lines.map((l) => l.text + term[l.ending]).join(""), "utf8");
}

// ---------------------------------------------------------------- tiny helpers (own implementations)
const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const DATE_RE = new RegExp(`^${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?$`, "i");
const DATE_LIST_RE = new RegExp(`^${MON}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\s*[,&+]\\s*${MON}\\.?\\s+\\d{1,2}`, "i");
const WEEKDAY_ONLY_RE = /^(sun|mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur)(day)?$/i;
const FULL_WEEKDAY_PLUS = /^(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+\S/i;

const num = (s: string) => Number(s);

export function tokens(s: string): string[] {
  return s.match(/\d+(?:\.\d+)?/g) ?? [];
}

function stripParens(s: string): string {
  let out = s.replace(/\([^)]*\)/g, " ");
  const i = out.indexOf("(");
  if (i >= 0) out = out.slice(0, i);
  return out.replace(/\s+/g, " ").trim();
}

function weekdayIndex(word: string): number | null {
  const w = word.toLowerCase().slice(0, 3);
  const idx = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(w);
  return idx >= 0 ? idx : null;
}

function isRealDate(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// ---------------------------------------------------------------- census output
export interface CensusDate {
  line: number;
  month: number;
  day: number;
  explicitYear: number | null;
  /** extra dates written on the same line (e.g. "August 7, August 8") */
  extraDates: number;
  /** Year after independent inference (null if impossible) */
  year: number | null;
  yearInferred: boolean;
  iso: string | null;
  /** Weekday word found on the adjacent line, if any (0=Sun) */
  weekdayNoted: number | null;
  weekdayMatches: boolean | null;
}

export interface LineCensus {
  rows: number;
  segments: number;
}

export interface FileCensus {
  fileName: string;
  sha256: string;
  bytes: number;
  hasBom: boolean;
  newlineStyle: "lf" | "crlf" | "cr" | "mixed" | "none";
  lineCount: number;
  nonBlank: number;
  headerNonBlank: number;
  dates: CensusDate[];
  weekdayLines: number;
  digitLed: number;
  ladderNameLines: number[];
  cardioDigitLed: number[];
  shorthandLines: { line: number; rows: number }[];
  /** digit-led lines that are neither ladder names nor cardio */
  dataSetLines: number;
  /** per data-set line expectations (keyed by line number) */
  perLine: Record<number, LineCensus>;
  expectedSetRows: number;
  expectedSegments: number;
  /** histogram of every numeric token on data set lines, parenthetical annotations removed */
  tokenHistogram: Record<string, number>;
  yearTransitions: { line: number; from: number; to: number }[];
}

function segmentCensus(text: string): LineCensus | null {
  const t = text.replace(/×/g, "x").replace(/(\d)x(\d)/gi, "$1 x $2").replace(/\bx\s+x\b/gi, "x").replace(/\s+/g, " ").trim();
  // shorthand expansions (explicitly stated set counts)
  let m = t.match(/^(\d+)\s*x\s*\(\s*(\d+)\s*sets?\s*\)$/i);
  if (m) return { rows: num(m[2]!), segments: num(m[2]!) };
  m = t.match(/^(\d+)\s*x\s*(\d+)\s*\(\s*sets?\s*\)$/i);
  if (m) return { rows: num(m[2]!), segments: num(m[2]!) };
  m = t.match(/^(\d+)\s*x\s*(\d+)\s*\(\s*(\d+)\s*total\s*\)$/i);
  if (m && num(m[1]!) * num(m[2]!) === num(m[3]!)) return { rows: num(m[2]!), segments: num(m[2]!) };
  m = t.match(/^(\d+)\s*total\s*\(\s*(\d+)\s*sets?\s*of\s*(\d+)\s*\)$/i);
  if (m && num(m[2]!) * num(m[3]!) === num(m[1]!)) return { rows: num(m[2]!), segments: num(m[2]!) };
  // "50lbs / 2:54" is one measurement, not a chain
  if (/^\d+(?:\.\d+)?\s*lbs?\s*\/\s*\d+:\d{2}$/i.test(t)) return { rows: 1, segments: 1 };
  // "6 + 25 x 10" = one set (plate stack)
  if (/^\d+(?:\.\d+)?\s*\+\s*\d+(?:\.\d+)?\s*x\s*\d+/i.test(t)) return { rows: 1, segments: 1 };
  // "30 x partner (12-11-10)" → one row per ladder step
  const partner = t.match(/^(\d+(?:\.\d+)?)\s*x\s*partner\s*(?:\(([^)]*)\))?\s*$/i);
  if (partner) {
    const ladder = (partner[2] ?? "").trim();
    const reps = ladder ? ladder.split("-").map((x) => x.trim()).filter((x) => /^\d+(?:\.\d+)?$/.test(x)) : [];
    const n = Math.max(1, reps.length);
    return { rows: n, segments: n };
  }
  // "25 x 2 (50 total, 25 each side)" → two per-side segments
  if (/\beach\s+side\b/i.test(t)) return { rows: 1, segments: 2 };
  // "60 - 40 (4 each)" [= 2 segments]; trailing set text after it adds more rows/segments
  const range = t.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*each\s*\)\s*(.*)$/i);
  if (range) {
    const rest = (range[4] ?? "").trim();
    if (!rest) return { rows: 1, segments: 2 };
    const more = segmentCensus(rest) ?? { rows: 1, segments: 1 };
    return { rows: 1 + more.rows, segments: 2 + more.segments };
  }

  let body = stripParens(t);
  body = body.replace(/\s+[HN]\/[HN]\b/gi, " ");
  const parts = body.split(/\s*(?:\/|->)\s*/).filter((p) => p.length > 0);
  if (parts.length === 0) return { rows: 1, segments: 1 };
  let segments = 0;
  for (const p of parts) {
    const xs = (p.match(/(?<![A-Za-z])[xz](?![A-Za-z])/gi) ?? []).length;
    const plus = (p.match(/\+\s*\d/g) ?? []).length;
    segments += 1 + Math.max(0, xs - 1) + plus;
  }
  return { rows: 1, segments };
}

function isCardioDigitLed(trimmed: string): boolean {
  if (!/^\d/.test(trimmed)) return false;
  const noParen = stripParens(trimmed);
  if (/^\d+(?:\.\d+)?\s*x\s*\d/i.test(noParen)) return false; // "60 x 2 Minutes", "135 x 10"
  if (/\d(?:\.\d+)?\s*(incline|speed|mph|miles?)\b/i.test(trimmed)) return true;
  if (/\btreadmill\b/i.test(trimmed)) return true;
  if (/^\d+(?:\.\d+)?\s*(hours?|hrs?|mins?|minutes?)\b/i.test(trimmed)) return true;
  return false;
}

export function runCensus(fileName: string, buffer: Buffer): FileCensus {
  const text = buffer.toString("utf8");
  const { lines, hasBom } = splitPhysicalLines(text);
  const endings = new Set(lines.map((l) => l.ending).filter((e) => e !== "none"));
  const newlineStyle: FileCensus["newlineStyle"] =
    endings.size === 0 ? "none" : endings.size > 1 ? "mixed" : ([...endings][0] as "lf" | "crlf" | "cr");

  const c: FileCensus = {
    fileName,
    sha256: sha256(buffer),
    bytes: buffer.length,
    hasBom,
    newlineStyle,
    lineCount: lines.length,
    nonBlank: 0,
    headerNonBlank: 0,
    dates: [],
    weekdayLines: 0,
    digitLed: 0,
    ladderNameLines: [],
    cardioDigitLed: [],
    shorthandLines: [],
    dataSetLines: 0,
    perLine: {},
    expectedSetRows: 0,
    expectedSegments: 0,
    tokenHistogram: {},
    yearTransitions: [],
  };

  const nonBlankIdx: number[] = [];
  lines.forEach((l, i) => {
    if (l.text.trim()) nonBlankIdx.push(i);
  });
  c.nonBlank = nonBlankIdx.length;

  // ---- pass 1: dates
  const dateIdx = new Set<number>();
  for (const i of nonBlankIdx) {
    const t = lines[i]!.text.trim();
    const m = t.match(DATE_RE);
    if (m) {
      c.dates.push({
        line: lines[i]!.no,
        month: MONTHS[m[1]!.toLowerCase().slice(0, 3)]!,
        day: num(m[2]!),
        explicitYear: m[3] ? num(m[3]) : null,
        extraDates: 0,
        year: null,
        yearInferred: false,
        iso: null,
        weekdayNoted: null,
        weekdayMatches: null,
      });
      dateIdx.add(i);
    } else if (DATE_LIST_RE.test(t)) {
      const first = t.match(new RegExp(`^${MON}\\.?\\s+(\\d{1,2})`, "i"))!;
      const all = t.match(new RegExp(`${MON}\\.?\\s+\\d{1,2}`, "gi")) ?? [];
      c.dates.push({
        line: lines[i]!.no,
        month: MONTHS[first[1]!.toLowerCase().slice(0, 3)]!,
        day: num(first[2]!),
        explicitYear: null,
        extraDates: Math.max(0, all.length - 1),
        year: null,
        yearInferred: false,
        iso: null,
        weekdayNoted: null,
        weekdayMatches: null,
      });
      dateIdx.add(i);
    }
  }

  const firstDateIdx = dateIdx.size ? Math.min(...dateIdx) : Infinity;

  // ---- pass 2: classify every non-blank line independently
  const weekdayLineIdx = new Set<number>();
  for (const i of nonBlankIdx) {
    if (dateIdx.has(i)) continue;
    const t = lines[i]!.text.trim();
    if (WEEKDAY_ONLY_RE.test(t) || FULL_WEEKDAY_PLUS.test(t)) {
      // a weekday line only counts when it sits directly beside a date line (previous or next non-blank)
      const pos = nonBlankIdx.indexOf(i);
      const prev = nonBlankIdx[pos - 1];
      const next = nonBlankIdx[pos + 1];
      if ((prev !== undefined && dateIdx.has(prev)) || (next !== undefined && dateIdx.has(next))) {
        weekdayLineIdx.add(i);
      }
    }
  }
  c.weekdayLines = weekdayLineIdx.size;

  for (const i of nonBlankIdx) {
    const line = lines[i]!;
    const t = line.text.trim();
    if (i < firstDateIdx && !weekdayLineIdx.has(i)) c.headerNonBlank++;
    if (dateIdx.has(i) || weekdayLineIdx.has(i)) continue;
    if (!/^(\d|body\b|x\s*\d)/i.test(t)) continue;
    c.digitLed++;
    if (/^\d+(?:-\d+)+\s+[A-Za-z]/.test(t)) {
      c.ladderNameLines.push(line.no);
      continue;
    }
    if (isCardioDigitLed(t)) {
      c.cardioDigitLed.push(line.no);
      continue;
    }
    c.dataSetLines++;
    const seg = segmentCensus(t)!;
    c.perLine[line.no] = seg;
    c.expectedSetRows += seg.rows;
    c.expectedSegments += seg.segments;
    // Multi-row from "A - B (N each) …" is not shorthand-expansion; only "(N sets)" forms are.
    if (
      seg.rows > 1 &&
      !/^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*\(/i.test(t) &&
      !/^\d+(?:\.\d+)?\s*x\s*partner\b/i.test(t)
    )
      c.shorthandLines.push({ line: line.no, rows: seg.rows });
    for (const tok of tokens(stripParens(t))) c.tokenHistogram[tok] = (c.tokenHistogram[tok] ?? 0) + 1;
  }

  // ---- weekdays beside dates (independent association)
  for (const d of c.dates) {
    const idx = lines.findIndex((l) => l.no === d.line);
    const pos = nonBlankIdx.indexOf(idx);
    const prevLine = nonBlankIdx[pos - 1] !== undefined ? lines[nonBlankIdx[pos - 1]!]!.text.trim() : "";
    const nextLine = nonBlankIdx[pos + 1] !== undefined ? lines[nonBlankIdx[pos + 1]!]!.text.trim() : "";
    const isWd = (x: string) => WEEKDAY_ONLY_RE.test(x) || FULL_WEEKDAY_PLUS.test(x);
    const pick = isWd(prevLine) ? prevLine : isWd(nextLine) ? nextLine : "";
    if (pick) d.weekdayNoted = weekdayIndex(pick);
  }

  // ---- independent year inference
  const headerText = lines
    .slice(0, firstDateIdx === Infinity ? lines.length : firstDateIdx)
    .map((l) => l.text)
    .join(" ");
  const hint = headerText.match(/\b((?:19|20)\d{2})\b/);
  let running: number | null = hint ? num(hint[1]!) : null;
  let prevMonth: number | null = null;
  for (const d of c.dates) {
    if (d.explicitYear !== null) {
      d.year = d.explicitYear;
      if (running !== null && running !== d.explicitYear) c.yearTransitions.push({ line: d.line, from: running, to: d.explicitYear });
      running = d.explicitYear;
    } else if (running !== null) {
      if (prevMonth !== null && prevMonth - d.month >= 6) {
        c.yearTransitions.push({ line: d.line, from: running, to: running + 1 });
        running += 1;
      }
      d.year = running;
      d.yearInferred = true;
    }
    prevMonth = d.month;
    if (d.year !== null && isRealDate(d.year, d.month, d.day)) {
      d.iso = `${String(d.year).padStart(4, "0")}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
      if (d.weekdayNoted !== null) {
        d.weekdayMatches = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() === d.weekdayNoted;
      }
    }
  }

  return c;
}
