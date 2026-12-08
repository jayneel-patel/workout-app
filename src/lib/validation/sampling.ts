/**
 * V8: deterministic human spot-check sampling and side-by-side rendering.
 * The same inputs and seed always select the same sessions, so a sign-off can be reproduced.
 */
import type { ParsedFile, ParsedSession, SetSegment } from "../importers/notes/types";

export type SampleReason =
  | "has_warning_or_error"
  | "has_unresolved_segment"
  | "has_unparsed_line"
  | "first_in_file"
  | "last_in_file"
  | "year_transition"
  | "conflicting_date"
  | "random_clean"
  | "random_pre2025";

export interface SampledSession {
  file: string;
  index: number;
  startLine: number;
  isoDate: string | null;
  reasons: SampleReason[];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hasUnresolved = (s: ParsedSession) =>
  s.exercises.some((e) => e.sets.some((x) => x.segments.some((g) => g.kind === "unresolved_extra" || g.kind === "unresolved_chain")));

export interface SampleOptions {
  seed: number;
  /** Sessions before this year get only a few random checks plus decision-type flags (see outliers.ts). */
  cutoffYear?: number;
  /** Random checks per file for pre-cutoff sessions. */
  preRandomPerFile?: number;
  cleanFraction?: number;
  minCleanPerFile?: number;
  duplicateDates?: Set<string>;
  conflictingDates?: Set<string>;
}

export function selectSample(files: ParsedFile[], opts: SampleOptions): SampledSession[] {
  const rand = mulberry32(opts.seed);
  const fraction = opts.cleanFraction ?? 0.1;
  const minClean = opts.minCleanPerFile ?? 3;
  const cutoff = opts.cutoffYear ?? 2025;
  const preRandom = opts.preRandomPerFile ?? 3;
  const out: SampledSession[] = [];

  for (const f of files) {
    const picked = new Map<number, SampleReason[]>();
    const add = (i: number, r: SampleReason) => {
      const arr = picked.get(i) ?? [];
      if (!arr.includes(r)) arr.push(r);
      picked.set(i, arr);
    };
    const isPre = (i: number) => {
      const y = f.sessions[i]?.year;
      return y !== null && y !== undefined && y < cutoff;
    };
    f.sessions.forEach((s, i) => {
      // Decision-type flags apply at any date: they change what gets stored.
      // Exact duplicates are identical text (verified by V7) and are not sampled again.
      if (s.isoDate && opts.conflictingDates?.has(s.isoDate)) add(i, "conflicting_date");
      if (s.exercises.some((e) => e.unparsedLines.length)) add(i, "has_unparsed_line");
      const prev = f.sessions[i - 1];
      if (prev && prev.year !== null && s.year !== null && prev.year !== s.year) {
        add(i - 1, "year_transition");
        add(i, "year_transition");
      }
      if (isPre(i)) return; // older sessions: only the decision-type checks above
      // Recent sessions: problems the parser flagged, unresolved segments, and first/last checks.
      if (s.issues.some((x) => x.severity !== "info") || s.exercises.some((e) => e.issues.some((x) => x.severity !== "info") || e.sets.some((x) => x.issues.some((y) => y.severity !== "info"))))
        add(i, "has_warning_or_error");
      if (hasUnresolved(s)) add(i, "has_unresolved_segment");
    });
    if (f.sessions.length) {
      add(0, "first_in_file");
      add(f.sessions.length - 1, "last_in_file");
    }
    // Random checks: recent sessions get `fraction` (min `minClean`); older sessions get `preRandom`.
    const recent = f.sessions.map((_, i) => i).filter((i) => !isPre(i) && !picked.has(i));
    const older = f.sessions.map((_, i) => i).filter((i) => isPre(i) && !picked.has(i));
    const take = (pool: number[], n: number, reason: SampleReason) => {
      for (let k = 0; k < n && pool.length; k++) add(pool.splice(Math.floor(rand() * pool.length), 1)[0]!, reason);
    };
    take(recent, Math.min(recent.length, Math.max(minClean, Math.ceil(recent.length * fraction))), "random_clean");
    take(older, Math.min(older.length, preRandom), "random_pre2025");
    for (const [i, reasons] of [...picked.entries()].sort((a, b) => a[0] - b[0])) {
      const s = f.sessions[i]!;
      out.push({ file: f.fileName, index: i, startLine: s.startLine, isoDate: s.isoDate, reasons });
    }
  }
  return out;
}

function fmtSegment(g: SetSegment): string {
  const w = g.weightKind === "bodyweight" ? "Body" : g.weight === null ? "?" : String(g.weight);
  const wk = g.weightKind === "added" ? "+" : "";
  const r = g.durationSeconds !== null ? `${g.durationSeconds}s` : g.reps === null ? "?" : String(g.reps);
  const side = g.side ? ` (${g.side === "left" ? "L" : "R"} hand)` : "";
  return `${wk}${w} × ${r}${side}${g.grip ? ` [${g.grip}]` : ""}${g.isFailure ? " [failure]" : ""} <${g.kind}>`;
}

/** What the database would hold for this session, in a compact textual form. */
export function renderParsedSession(s: ParsedSession): string {
  const out: string[] = [];
  out.push(`date=${s.isoDate ?? "UNKNOWN"}${s.yearInferred ? " (year inferred)" : ""}  title=${s.titleRaw ?? "-"}  weekday=${s.weekdayRaw ?? "-"}`);
  for (const e of s.exercises) {
    out.push(`  ${e.rawName}${e.qualifiers.length ? `  {${e.qualifiers.join("; ")}}` : ""}`);
    e.sets.forEach((st, i) => {
      const flags = [...st.tags, ...st.issues.filter((x) => x.severity !== "info").map((x) => `!${x.code}`)];
      out.push(`    set ${i + 1}: ${st.segments.map(fmtSegment).join("  →  ")}${flags.length ? `   [${flags.join(", ")}]` : ""}${st.expandedFrom ? `   (expanded from "${st.expandedFrom}")` : ""}`);
    });
    for (const c of e.cardio)
      out.push(`    cardio: incline=${c.inclinePercent ?? "?"} speed=${c.speedMph ?? "?"} min=${c.durationMinutes ?? "?"} miles=${c.distanceMiles ?? "?"}${c.isTotal ? " (total line)" : ""}`);
    for (const u of e.unparsedLines) out.push(`    UNPARSED line ${u.sourceLine}: ${u.raw}  (${u.reason})`);
  }
  return out.join("\n");
}

export function renderSideBySide(s: ParsedSession, reasons: SampleReason[]): string {
  return [
    `### ${s.sourceFile} · lines ${s.startLine}–${s.endLine} · ${s.isoDate ?? "no date"}`,
    `Why sampled: ${reasons.join(", ")}`,
    "",
    "**Original text (verbatim)**",
    "```",
    s.rawText,
    "```",
    "**What the import would store**",
    "```",
    renderParsedSession(s),
    "```",
    "- [ ] I checked this session matches my notes",
    "",
  ].join("\n");
}
