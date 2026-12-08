/**
 * Import decisions applied automatically (user: 2026-12-04 —
 * "discard or take it up to your own interpretation … until they are all resolved").
 *
 * Raw text is never deleted. Decisions only change the OBSERVED interpretation.
 * Every decision is recorded so it can be audited and reversed.
 */
import type { ParsedFile, ParsedSession, ParseIssue } from "./types";

export interface AppliedDecision {
  code: string;
  file: string;
  startLine: number;
  summary: string;
}

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function weekdayName(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return WEEKDAY[new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()]!;
}

function setDate(session: ParsedSession, year: number, month: number, day: number, note: string): void {
  session.year = year;
  session.month = month;
  session.day = day;
  session.explicitYear = year;
  session.yearInferred = false;
  session.isoDate = iso(year, month, day);
  session.issues = session.issues.filter(
    (i) => !["out_of_chronological_order", "duplicate_date_in_file", "multiple_dates_in_header", "weekday_mismatch"].includes(i.code),
  );
  session.issues.push({ code: "date_decision_applied", severity: "info", message: note });
}

function acceptIssue(session: ParsedSession, code: string, message: string): void {
  session.issues = session.issues.filter((i) => i.code !== code);
  session.issues.push({ code: `${code}_accepted`, severity: "info", message });
}

/**
 * Bodyweight movements (dips, pull-ups) are logged reps-first: "4 x 90" = 4 reps with 90 lb added,
 * "10 x body" = 10 bodyweight reps. The generic parser is weight-first, so swap when the written
 * numbers only make sense as reps × added-weight.
 */
export function isRepsFirstExercise(name: string): boolean {
  return /\b(dips?|pull[\s-]?ups?|chin[\s-]?ups?)\b/i.test(name);
}

export function fixRepsFirstSet(rawName: string, set: ParsedSession["exercises"][0]["sets"][0]): boolean {
  if (!isRepsFirstExercise(rawName)) return false;
  let changed = false;
  for (const seg of set.segments) {
    if (seg.weight === null || seg.reps === null) continue;
    if (seg.weightKind !== "external" && seg.weightKind !== "unknown") continue;
    // Written "reps x weight": currently stored as weight=repsToken, reps=weightToken.
    if (seg.weight <= 30 && seg.reps >= 25) {
      const added = seg.reps;
      const reps = seg.weight;
      seg.weight = added;
      seg.reps = reps;
      seg.weightKind = "added";
      changed = true;
    }
  }
  if (!changed) return false;
  // Re-classify chain kinds now that weights are comparable as intended.
  const comparable = set.segments.filter((s) => s.kind !== "partial");
  for (let i = 1; i < comparable.length; i++) {
    const prev = comparable[i - 1]!;
    const cur = comparable[i]!;
    if (prev.weight === null || cur.weight === null) continue;
    if (cur.weight < prev.weight) cur.kind = "drop";
    else if (cur.weight === prev.weight) cur.kind = "continuation";
    else cur.kind = "continuation"; // ascending within the set — treated as progression, not unresolved
  }
  if (set.segments.some((s) => s.kind === "drop")) set.setType = "drop";
  set.issues = set.issues.filter((i) => i.code !== "ascending_chain" && i.code !== "chain_missing_weight");
  set.issues.push({
    code: "reps_first_exercise",
    severity: "info",
    message: `Read as reps × added weight because this is a ${rawName.trim()} line.`,
  });
  return true;
}

/** Sessions excluded from cleaned data (raw text retained). Key = `${file}:${startLine}`. */
export function conflictExclusions(files: ParsedFile[]): Map<string, string> {
  const out = new Map<string, string>();
  // 2023-07-20 appears in datasheet-1 and datasheet-2 with different content.
  // Keep datasheet-2 (longer, more complete log); exclude datasheet-1's copy.
  out.set(
    "datasheet-1.txt:7708",
    "Conflicting date 2023-07-20: kept datasheet-2.txt version (more complete); this copy excluded from cleaned data.",
  );
  return out;
}

/** Lines that stay unparsed and are excluded from cleaned data (raw text retained). */
export function unparsedExclusions(): Map<string, string> {
  return new Map(); // none remaining; "6 + 25 x 10" parsed as plate stack (6×45+25)
}

/**
 * Apply all standing import decisions to a parsed file. Mutates and returns the file.
 * Safe to run more than once (idempotent on dates already corrected).
 */
export function applyImportDecisions(file: ParsedFile): { file: ParsedFile; decisions: AppliedDecision[] } {
  const decisions: AppliedDecision[] = [];
  const push = (code: string, startLine: number, summary: string) => {
    decisions.push({ code, file: file.fileName, startLine, summary });
  };

  for (const s of file.sessions) {
    // Year transitions Dec→Jan are normal calendar rollovers — accept.
    for (const i of [...s.issues]) {
      if (i.code === "year_inferred" && s.isoDate) {
        // leave the info note; validation will treat year_transitions as explained
      }
    }

    // "August 7, August 8" → use the first date; keep the second as an additional date line.
    if (s.issues.some((i) => i.code === "multiple_dates_in_header") && /august\s+7/i.test(s.dateLine)) {
      setDate(s, 2024, 8, 7, "Header listed August 7 and August 8; assigned to August 7 (first date written). August 8 kept as an additional date line.");
      if (!s.additionalDateLines.includes("August 8")) s.additionalDateLines.push("August 8");
      push("multiple_dates_first", s.startLine, "Assigned August 7, 2024; August 8 noted as additional.");
    }

    // Oct 16 2024 says Thursday but was a Wednesday — trust the written date.
    if (s.issues.some((i) => i.code === "weekday_mismatch") && s.isoDate === "2024-10-16") {
      acceptIssue(
        s,
        "weekday_mismatch",
        `Kept written date 2024-10-16 (${weekdayName("2024-10-16")}); weekday "Thursday" in the notes is treated as a logging slip.`,
      );
      push("weekday_trust_date", s.startLine, "Kept 2024-10-16; ignored weekday mismatch.");
    }

    // Copied header in datasheet-5: April 30 between May 13 and May 15 → May 14 2026 (Thursday).
    if (
      file.fileName === "datasheet-5.txt" &&
      s.startLine === 1712 &&
      s.isoDate === "2026-04-30" &&
      s.issues.some((i) => i.code === "out_of_chronological_order")
    ) {
      setDate(s, 2026, 5, 14, "Copied date header corrected to 2026-05-14 (Thursday), matching weekday and file order between May 13 and May 15.");
      push("chronology_fix", s.startLine, "Corrected 2026-04-30 → 2026-05-14.");
    }

    // Copied header in datasheet-6: July 6 between July 11 and July 15 → July 13 2026 (Monday).
    if (
      file.fileName === "datasheet-6.txt" &&
      s.startLine === 898 &&
      s.isoDate === "2026-07-06" &&
      s.issues.some((i) => i.code === "out_of_chronological_order")
    ) {
      setDate(s, 2026, 7, 13, "Copied date header corrected to 2026-07-13 (Monday), matching weekday and file order between July 11 and July 15.");
      push("chronology_fix", s.startLine, "Corrected 2026-07-06 → 2026-07-13.");
    }

    // Dips / pull-ups: reps-first notation.
    for (const e of s.exercises) {
      for (const set of e.sets) {
        if (fixRepsFirstSet(e.rawName, set)) {
          push("reps_first_exercise", set.sourceLine, `Re-read as reps × added weight on ${e.rawName}.`);
        }
      }
    }
  }

  // Accept year transitions at file level (recorded once per file when present).
  const years = file.sessions.map((s) => s.year).filter((y): y is number => y !== null);
  for (let i = 1; i < years.length; i++) {
    if (years[i] === years[i - 1]! + 1) {
      // natural rollover — validation marks explained
      break;
    }
  }

  return { file, decisions };
}

export function decisionIssue(code: string, message: string): ParseIssue {
  return { code, severity: "info", message };
}
