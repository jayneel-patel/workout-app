import { isCardioDataLine, isCardioName, mergeCardioLine } from "./cardio";
import {
  dayOfWeek,
  isValidCalendarDate,
  MONTHS,
  parseDateLine,
  parseWeekdayLine,
  toIsoDate,
  weekdayIndex,
} from "./dates";
import { applyImportDecisions } from "./decisions";
import { looksLikeSetLine, parseSetLine } from "./setLine";
import type {
  LineAccounting,
  ParseIssue,
  ParsedExerciseBlock,
  ParsedFile,
  ParsedSession,
} from "./types";

export const PARSER_VERSION = "notes-0.2.0";

const TITLE_VOCAB = new Set([
  "chest",
  "back",
  "bicep",
  "biceps",
  "tricep",
  "triceps",
  "shoulder",
  "shoulders",
  "arm",
  "arms",
  "leg",
  "legs",
  "cardio",
  "abs",
  "forearm",
  "forearms",
  "random",
  "and",
  "some",
  "basketball",
  "tomorrow",
]);

export function stripParens(text: string): { base: string; inner: string[] } {
  const inner: string[] = [];
  const base = text
    .replace(/\(([^)]*)\)/g, (_m, g: string) => {
      inner.push(g.trim());
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { base, inner };
}

export function isTitleLine(text: string): boolean {
  const { base } = stripParens(text);
  const tokens = base
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every((t) => TITLE_VOCAB.has(t) || /^v\d+$/.test(t));
}

function isLocationLine(text: string): boolean {
  return /\bgym\b/i.test(text) || /^\((?:home|school|hotel|work)[^)]*\)$/i.test(text.trim());
}

interface Line {
  no: number; // 1-based
  raw: string;
  text: string; // trimmed
}

function parseMonthYearHint(headerLines: string[]): { year: number | null; month: number | null } {
  const joined = headerLines.join(" ");
  const m = joined.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(?:\d{1,2}\s+)?(\d{4})\b/i);
  if (m) return { month: MONTHS[m[1]!.toLowerCase()] ?? null, year: Number(m[2]) };
  return { year: null, month: null };
}

export function parseNotesFile(fileName: string, content: string): ParsedFile {
  const rawLines = content.split(/\r?\n/);
  const lines: Line[] = rawLines.map((raw, i) => ({ no: i + 1, raw, text: raw.trim() }));

  const acct: LineAccounting = {
    nonBlankLines: lines.filter((l) => l.text).length,
    header: 0,
    date: 0,
    weekday: 0,
    location: 0,
    title: 0,
    exerciseName: 0,
    set: 0,
    cardio: 0,
    qualifier: 0,
    unparsed: 0,
  };

  const headerLines: string[] = [];
  const sessions: ParsedSession[] = [];
  let current = null as ParsedSession | null;
  let zone: "header" | "body" = "header";
  let exercise = null as ParsedExerciseBlock | null;
  let titleSeen = false;

  // Find the next non-blank line index after i
  const nextNonBlank = (i: number): number => {
    for (let j = i + 1; j < lines.length; j++) if (lines[j]!.text) return j;
    return -1;
  };

  let pendingWeekday: { raw: string; lineNo: number } | null = null;
  let sessionStartOverride: number | null = null;

  const startExercise = (rawName: string, lineNo: number, implicit = false): ParsedExerciseBlock => {
    const { base, inner } = stripParens(rawName);
    const block: ParsedExerciseBlock = {
      rawName,
      baseName: base || rawName,
      qualifiers: inner,
      sourceLine: lineNo,
      order: current!.exercises.length + 1,
      isCardio: isCardioName(base || rawName),
      sets: [],
      cardio: [],
      lineNotes: [],
      unparsedLines: [],
      implicitName: implicit,
      issues: [],
    };
    // Names like "Seated 15 x 15" / "Seated Dumbell 15 x 2" are exercise names (tempo/isometric), not set lines.
    if (/\d\s*x\s*\d/i.test(rawName) && !implicit && !/^(seated|standing|incline|decline)\b/i.test(rawName.trim())) {
      block.issues.push({
        code: "name_contains_set_data",
        severity: "info",
        message: "Exercise name line appears to contain set data.",
      });
    }
    current!.exercises.push(block);
    exercise = block;
    return block;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line.text) continue;

    // --- Before the first session: file header lines ---
    const dateParsed = parseDateLine(line.text);
    if (!current && !dateParsed) {
      // A weekday line right before the first date belongs to that date
      const wd = parseWeekdayLine(line.text);
      const nn = nextNonBlank(i);
      if (wd && !wd.trailing && nn >= 0 && parseDateLine(lines[nn]!.text)) {
        pendingWeekday = { raw: line.text, lineNo: line.no };
        sessionStartOverride = line.no;
        acct.weekday++;
        continue;
      }
      headerLines.push(line.text);
      acct.header++;
      continue;
    }

    // --- Date line: starts a new session ---
    if (dateParsed) {
      const sessionStart = sessionStartOverride ?? line.no;
      if (current) current.endLine = (sessionStartOverride ?? line.no) - 1;
      const session: ParsedSession = {
        index: sessions.length,
        sourceFile: fileName,
        startLine: sessionStart,
        endLine: line.no,
        rawText: "",
        dateLine: line.text,
        month: dateParsed.month,
        day: dateParsed.day,
        explicitYear: dateParsed.year,
        year: dateParsed.year,
        yearInferred: false,
        isoDate: null,
        additionalDateLines: dateParsed.extras.map((e) => `${e.month}/${e.day}${e.year ? "/" + e.year : ""}`),
        weekdayRaw: pendingWeekday?.raw ?? null,
        locationHints: [],
        titleRaw: null,
        titleQualifiers: [],
        exercises: [],
        issues: [],
      };
      if (dateParsed.extras.length > 0) {
        session.issues.push({
          code: "multiple_dates_in_header",
          severity: "error",
          message: `Date line lists several dates (${line.text}); a single session cannot be assigned a date without your confirmation.`,
        });
      }
      pendingWeekday = null;
      sessionStartOverride = null;
      sessions.push(session);
      current = session;
      acct.date++;
      zone = "header";
      exercise = null;
      titleSeen = false;
      continue;
    }

    if (!current) continue; // unreachable, keeps TS happy
    const session: ParsedSession = current;

    // --- Weekday lines ---
    const wd = parseWeekdayLine(line.text);
    if (wd) {
      const nn = nextNonBlank(i);
      const nextIsDate = nn >= 0 && !!parseDateLine(lines[nn]!.text);
      if (nextIsDate && !wd.trailing) {
        // Weekday written BEFORE the next date line ("Wednesday\nMay 22")
        pendingWeekday = { raw: line.text, lineNo: line.no };
        sessionStartOverride = line.no;
        acct.weekday++;
        continue;
      }
      if (zone === "header" && session.weekdayRaw === null && session.exercises.length === 0) {
        session.weekdayRaw = wd.weekday;
        acct.weekday++;
        if (wd.trailing) {
          // e.g. "Friday Drexel" => weekday + location text
          session.locationHints.push(wd.trailing);
        }
        continue;
      }
    }

    if (zone === "header") {
      if (isLocationLine(line.text)) {
        session.locationHints.push(line.text);
        acct.location++;
        continue;
      }
      if (!titleSeen && isTitleLine(line.text)) {
        const { base, inner } = stripParens(line.text);
        session.titleRaw = line.text;
        session.titleQualifiers = inner;
        void base;
        titleSeen = true;
        acct.title++;
        continue;
      }
      zone = "body";
    }

    // --- Body: cardio data, set lines, qualifier notes, exercise names ---
    if (isCardioDataLine(line.text) && !/^\d+(\.\d+)?\s*x\s*\d/.test(line.text.replace(/\([^)]*\)/g, "").trim())) {
      if (!exercise || !exercise.isCardio) {
        // "Incline treadmill 12 incline" style line names the exercise and carries data
        const looksNamed = /[A-Za-z]{4,}.*\d|treadmill/i.test(line.text) && /treadmill|cardio/i.test(line.text);
        if (looksNamed) {
          const nameOnly = line.text.replace(/\d+(?:\.\d+)?\s*(incline|speed|mph|miles?|mins?|minutes?)\b/gi, "").trim();
          startExercise(nameOnly || "Treadmill", line.no);
        } else {
          startExercise("(cardio — unnamed)", line.no, true);
        }
        exercise!.isCardio = true;
      }
      mergeCardioLine(exercise!.cardio, line.text, line.no);
      acct.cardio++;
      continue;
    }

    if (exercise && exercise.isCardio && /^\d+(?:\.\d+)?\s*(mins?|minutes?)\b/i.test(line.text)) {
      mergeCardioLine(exercise.cardio, line.text, line.no);
      acct.cardio++;
      continue;
    }

    // Ladder protocols written as names, e.g. "10-9-8 bicep curl", "21-7 EZ Bar"
    const isLadderName = /^\d+(?:-\d+)+\s+[A-Za-z]/.test(line.text);

    if (!isLadderName && looksLikeSetLine(line.text)) {
      const result = parseSetLine(line.raw, line.no);
      if (!exercise) {
        startExercise("(no exercise name)", line.no, true);
        exercise!.issues.push({
          code: "sets_before_exercise_name",
          severity: "warning",
          message: "Set lines appear before any exercise name in this session.",
        });
      }
      if (result.status === "parsed") {
        exercise!.sets.push(...result.sets);
        acct.set++;
      } else {
        exercise!.unparsedLines.push({
          sourceLine: line.no,
          raw: line.text,
          reason: result.status === "unparsed" ? result.reason : "Unrecognised",
        });
        acct.unparsed++;
      }
      continue;
    }

    // Gym/location markers written in the middle of a session ("New Gym", "(Home Gym)")
    if (isLocationLine(line.text) && !/\d\s*x\s*\d/.test(line.text)) {
      session.locationHints.push(line.text);
      session.issues.push({
        code: "location_mid_session",
        severity: "info",
        message: `Location "${line.text}" appears mid-session (line ${line.no}); applies to following exercises?`,
      });
      acct.location++;
      continue;
    }

    // Paren-only lines such as "(2H x 8W)" are setup notes for the current exercise
    if (/^\([^)]*\)$/.test(line.text) && exercise) {
      exercise.lineNotes.push({
        sourceLine: line.no,
        afterSetCount: exercise.sets.length,
        text: line.text,
      });
      acct.qualifier++;
      continue;
    }

    // Otherwise: a new exercise name
    const started = startExercise(line.text, line.no);
    if (isTitleLine(line.text) && !/^(cardio|abs)$/i.test(line.text)) {
      started.issues.push({
        code: "title_like_line_in_body",
        severity: "warning",
        message:
          'This line looks like a workout title ("Chest and Triceps") but appears after exercises. A new session date may be missing.',
      });
    }
    acct.exerciseName++;
    // Treadmill/cardio name lines carry no sets; handled above for data lines
  }

  // --- Finalise sessions ---
  sessions.forEach((s, i) => {
    const next = sessions[i + 1];
    s.endLine = next ? next.startLine - 1 : lines.length;
    // trim trailing blank lines from the range
    while (s.endLine > s.startLine && !lines[s.endLine - 1]!.text) s.endLine--;
    s.rawText = lines
      .slice(s.startLine - 1, s.endLine)
      .map((l) => l.raw)
      .join("\n");
  });

  assignYears(sessions, headerLines);
  for (const s of sessions) validateSession(s);
  flagChronology(sessions);

  const parsed: ParsedFile = { parserVersion: PARSER_VERSION, fileName, headerLines, sessions, lineAccounting: acct };
  return applyImportDecisions(parsed).file;
}

function assignYears(sessions: ParsedSession[], headerLines: string[]) {
  const hint = parseMonthYearHint(headerLines);
  let runningYear: number | null = hint.year;
  let prevMonth: number | null = null;
  let firstYearless = true;

  for (const s of sessions) {
    if (s.explicitYear !== null) {
      s.year = s.explicitYear;
      s.yearInferred = false;
      runningYear = s.explicitYear;
      prevMonth = s.month;
      firstYearless = false;
      continue;
    }
    if (runningYear === null) {
      s.year = null;
      s.issues.push({
        code: "year_unknown",
        severity: "error",
        message: "No year in this file and none could be inferred from the file header.",
      });
      prevMonth = s.month;
      continue;
    }
    if (prevMonth !== null && prevMonth - s.month >= 6) runningYear += 1; // e.g. Dec -> Jan
    else if (prevMonth !== null && s.month < prevMonth) {
      s.issues.push({
        code: "month_out_of_order",
        severity: "warning",
        message: `Month goes backwards (${prevMonth} -> ${s.month}) without a year rollover; the inferred year may be wrong.`,
      });
    }
    if (firstYearless && hint.month !== null && s.month !== hint.month) {
      s.issues.push({
        code: "first_month_differs_from_header",
        severity: "warning",
        message: "First session month differs from the month in the file header.",
      });
    }
    firstYearless = false;
    s.year = runningYear;
    s.yearInferred = true;
    s.issues.push({
      code: "year_inferred",
      severity: "info",
      message: `Year ${runningYear} inferred from file header and month order.`,
    });
    prevMonth = s.month;
  }
}

function validateSession(s: ParsedSession) {
  if (s.year !== null) {
    if (!isValidCalendarDate(s.year, s.month, s.day)) {
      s.issues.push({
        code: "invalid_calendar_date",
        severity: "error",
        message: `${s.year}-${s.month}-${s.day} is not a real calendar date.`,
      });
    } else {
      s.isoDate = toIsoDate(s.year, s.month, s.day);
      if (s.weekdayRaw) {
        const wi = weekdayIndex(s.weekdayRaw);
        if (wi !== null && wi !== dayOfWeek(s.year, s.month, s.day)) {
          s.issues.push({
            code: "weekday_mismatch",
            severity: "warning",
            message: `Notes say "${s.weekdayRaw}" but ${s.isoDate} is a different weekday. (Often a shifted gym day, or a wrong inferred year.)`,
          });
        }
      }
    }
  }
  if (s.exercises.length === 0) {
    s.issues.push({
      code: "session_without_exercises",
      severity: "info",
      message: "Session has a date but no exercise lines.",
    } satisfies ParseIssue);
  }
  for (const ex of s.exercises) {
    if (ex.sets.length === 0 && ex.cardio.length === 0 && !ex.implicitName) {
      ex.issues.push({
        code: "exercise_without_sets",
        severity: "info",
        message: "Exercise name has no set lines (may be a note, a marker such as 'Abs', or a section label).",
      });
    }
  }
}

/**
 * Flags sessions whose date is out of chronological order relative to their neighbours, or that
 * duplicate another date in the same file. Suggestions are weekday-consistent candidate dates that
 * fall between the neighbouring sessions. Suggestions are NEVER applied automatically.
 */
function flagChronology(sessions: ParsedSession[]) {
  const dated = sessions.filter((s) => s.isoDate);
  const seen = new Map<string, ParsedSession>();
  for (const s of dated) {
    const dup = seen.get(s.isoDate!);
    if (dup) {
      s.issues.push({
        code: "duplicate_date_in_file",
        severity: "warning",
        message: `Same date as the session starting at line ${dup.startLine}. The date header may have been copied and not updated.`,
      });
    } else seen.set(s.isoDate!, s);
  }
  for (let i = 0; i < dated.length; i++) {
    const s = dated[i]!;
    const prev = dated[i - 1];
    const next = dated[i + 1];
    if (!prev || !next || prev.isoDate! > next.isoDate!) continue;
    if (s.isoDate! >= prev.isoDate! && s.isoDate! <= next.isoDate!) continue;
    const suggestions: string[] = [];
    const wi = s.weekdayRaw ? weekdayIndex(s.weekdayRaw) : null;
    if (wi !== null) {
      const start = new Date(prev.isoDate! + "T00:00:00Z");
      const end = new Date(next.isoDate! + "T00:00:00Z");
      for (let d = new Date(start.getTime() + 86400000); d < end; d = new Date(d.getTime() + 86400000)) {
        if (d.getUTCDay() === wi) suggestions.push(d.toISOString().slice(0, 10));
      }
    }
    s.issues.push({
      code: "out_of_chronological_order",
      severity: "warning",
      message:
        `Date ${s.isoDate} sits between ${prev.isoDate} and ${next.isoDate} in the file.` +
        (suggestions.length ? ` Possible intended date(s) matching "${s.weekdayRaw}": ${suggestions.join(", ")}.` : ""),
    });
  }
}
