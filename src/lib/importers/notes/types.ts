/**
 * Types for the plain-text (Notes app) workout log importer.
 *
 * Design rules (see docs/ARCHITECTURE.md):
 *  - Every non-blank source line is accounted for (parsed, or kept as an unparsed/qualifier line).
 *  - Nothing is invented: unknown values stay `null` and the set/line is flagged for review.
 *  - Raw text is preserved next to every parsed structure.
 */

export type IssueSeverity = "info" | "warning" | "error";

export interface ParseIssue {
  code: string;
  severity: IssueSeverity;
  message: string;
}

/**
 * How a segment relates to the set it belongs to.
 *  - main:       the first (or only) segment of a set
 *  - drop:       weight reduced after the previous segment, same set (drop set)
 *  - continuation: same weight, more reps after a short rest, same set (rest-pause style),
 *                 or a grip switch at the same weight (e.g. normal -> hammer curl)
 *  - partial:    partial reps after the full reps (written like "90 x 10 x 5p")
 *  - unresolved_extra: an extra rep count whose meaning depends on the exercise
 *                 (e.g. "60 x 12 x 2"); excluded from rep totals until confirmed
 *  - unresolved_chain: chained segments where weight went UP; needs review
 */
export type SegmentKind =
  | "main"
  | "drop"
  | "continuation"
  | "partial"
  | "unresolved_extra"
  | "unresolved_chain";

/**
 *  - external:  weight is an absolute number as logged (lb; cable stack numbers are resolved later per equipment)
 *  - bodyweight: bodyweight only ("Body")
 *  - added:     weight added on top of bodyweight ("10 (10lb)", "Body x 10" w/ 45 x 5)
 *  - unknown:   a bare rep count with no weight information ("10"); resolved later using exercise metadata
 */
export type WeightKind = "external" | "bodyweight" | "added" | "unknown";

export type Grip = "normal" | "hammer";

/**
 * Which hand the reps were done with, when the notes say so ("14 x 8L x 6R" = 8 left, 6 right at 14).
 * null = not stated (both hands, or a bilateral movement).
 */
export type Side = "left" | "right" | null;

export interface SetSegment {
  kind: SegmentKind;
  weight: number | null;
  weightKind: WeightKind;
  reps: number | null;
  side: Side;
  durationSeconds: number | null;
  grip: Grip | null;
  isFailure: boolean;
  raw: string;
  /** True when this segment was written in the same slash-free part as the previous (rest-pause "x N", "+ N", or other-hand reps). */
  samePartAsPrevious?: boolean;
}

export type SetType = "working" | "drop" | "failure";

export interface ParsedSet {
  /** 1-based line number in the source file */
  sourceLine: number;
  raw: string;
  segments: SetSegment[];
  setType: SetType;
  /** Normalised tags recognised from annotations (spotter, slow, paused, both, single_arm, assisted, pain_mention ...) */
  tags: string[];
  /** Unrecognised annotation text, kept verbatim */
  notes: string[];
  /** All parenthetical annotations, kept verbatim */
  annotations: string[];
  issues: ParseIssue[];
  /** Set when one shorthand line was expanded into several sets, e.g. "10 x (5 sets)" */
  expandedFrom?: string;
}

export interface CardioRecord {
  inclinePercent: number | null;
  speedMph: number | null;
  durationMinutes: number | null;
  distanceMiles: number | null;
  /** True for a "Total: 5 Miles" style summary line (not a separate bout) */
  isTotal: boolean;
  rawLines: string[];
  sourceLines: number[];
}

export interface ExerciseLineNote {
  sourceLine: number;
  /** Number of sets already recorded for the exercise when the note appeared */
  afterSetCount: number;
  text: string;
}

export interface ParsedExerciseBlock {
  /** Exactly what was written on the exercise-name line */
  rawName: string;
  /** Name with parenthetical qualifiers removed */
  baseName: string;
  /** Parenthetical qualifiers, e.g. "#2", "MAG Short", "8W x 4H" */
  qualifiers: string[];
  sourceLine: number;
  order: number;
  isCardio: boolean;
  sets: ParsedSet[];
  cardio: CardioRecord[];
  /** Lines inside the block that were neither sets nor names (kept verbatim) */
  lineNotes: ExerciseLineNote[];
  /** Set-like lines that could not be parsed (kept verbatim, flagged) */
  unparsedLines: { sourceLine: number; raw: string; reason: string }[];
  /** True when sets appeared before any exercise name */
  implicitName: boolean;
  issues: ParseIssue[];
}

export interface ParsedSession {
  /** Index within the file, 0-based */
  index: number;
  sourceFile: string;
  startLine: number;
  endLine: number;
  /** Verbatim source text for this session (includes weekday/date/title/exercise lines) */
  rawText: string;
  dateLine: string;
  month: number;
  day: number;
  /** Year written in the notes, if any */
  explicitYear: number | null;
  /** Year used for the date (explicit or inferred from month rollover) */
  year: number | null;
  yearInferred: boolean;
  /** ISO date (YYYY-MM-DD) when resolvable */
  isoDate: string | null;
  additionalDateLines: string[];
  weekdayRaw: string | null;
  locationHints: string[];
  titleRaw: string | null;
  titleQualifiers: string[];
  exercises: ParsedExerciseBlock[];
  issues: ParseIssue[];
}

export interface ParsedFile {
  parserVersion: string;
  fileName: string;
  headerLines: string[];
  sessions: ParsedSession[];
  /** Counts used to prove every non-blank line was accounted for */
  lineAccounting: LineAccounting;
}

export interface LineAccounting {
  nonBlankLines: number;
  header: number;
  date: number;
  weekday: number;
  location: number;
  title: number;
  exerciseName: number;
  set: number;
  cardio: number;
  qualifier: number;
  unparsed: number;
}
