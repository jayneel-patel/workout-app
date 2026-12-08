import type { ParsedFile, ParsedSession } from "../importers/notes/types";
import type { RawLine } from "../validation/census";

export type LineClass =
  | "blank"
  | "file_header"
  | "date"
  | "weekday"
  | "location"
  | "title"
  | "exercise_name"
  | "set"
  | "cardio"
  | "qualifier"
  | "unparsed";

export interface ClassifiedLine {
  lineNo: number;
  rawText: string;
  lineEnding: RawLine["ending"];
  lineClass: LineClass;
  /** Which raw_import_records.record_index this line belongs to (0 = file header). */
  recordIndex: number;
}

/**
 * Assign every physical line (including blanks) to a record + line_class using the
 * parser's known line numbers. Unknown non-blank lines inside a session → qualifier.
 */
export function classifyPhysicalLines(parsed: ParsedFile, physical: RawLine[]): ClassifiedLine[] {
  const byNo = new Map<number, LineClass>();

  for (const s of parsed.sessions) {
    markSessionKnownLines(s, byNo);
  }

  const firstSessionStart = parsed.sessions[0]?.startLine ?? physical.length + 1;
  const out: ClassifiedLine[] = [];

  for (const pl of physical) {
    let recordIndex = 0;
    let lineClass: LineClass = "blank";

    if (!pl.text.trim()) {
      lineClass = "blank";
      if (pl.no >= firstSessionStart) {
        const sess = sessionForLine(parsed.sessions, pl.no);
        recordIndex = sess ? sess.index + 1 : 0;
      } else {
        recordIndex = 0;
      }
    } else if (pl.no < firstSessionStart) {
      recordIndex = 0;
      lineClass = "file_header";
    } else {
      const sess = sessionForLine(parsed.sessions, pl.no);
      recordIndex = sess ? sess.index + 1 : 0;
      lineClass = byNo.get(pl.no) ?? "qualifier";
    }

    out.push({
      lineNo: pl.no,
      rawText: pl.text,
      lineEnding: pl.ending,
      lineClass,
      recordIndex,
    });
  }

  return out;
}

function sessionForLine(sessions: ParsedSession[], lineNo: number): ParsedSession | null {
  for (const s of sessions) {
    if (lineNo >= s.startLine && lineNo <= s.endLine) return s;
  }
  return null;
}

function markSessionKnownLines(s: ParsedSession, byNo: Map<number, LineClass>): void {
  // Date line: first non-blank matching dateLine text within the session header area.
  const dateHit = findLineInRange(s, s.dateLine);
  if (dateHit) byNo.set(dateHit, "date");

  if (s.weekdayRaw) {
    const wd = findLineInRange(s, s.weekdayRaw);
    if (wd) byNo.set(wd, "weekday");
  }

  for (const loc of s.locationHints) {
    const hit = findLineInRange(s, loc);
    if (hit && !byNo.has(hit)) byNo.set(hit, "location");
  }

  if (s.titleRaw) {
    const hit = findLineInRange(s, s.titleRaw);
    if (hit) byNo.set(hit, "title");
  }

  for (const ex of s.exercises) {
    if (!ex.implicitName) byNo.set(ex.sourceLine, "exercise_name");
    for (const set of ex.sets) byNo.set(set.sourceLine, "set");
    for (const c of ex.cardio) for (const ln of c.sourceLines) byNo.set(ln, "cardio");
    for (const n of ex.lineNotes) byNo.set(n.sourceLine, "qualifier");
    for (const u of ex.unparsedLines) byNo.set(u.sourceLine, "unparsed");
  }
}

function findLineInRange(s: ParsedSession, text: string): number | null {
  const want = text.trim();
  const lines = s.rawText.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.trim() === want) return s.startLine + i;
  }
  return null;
}
