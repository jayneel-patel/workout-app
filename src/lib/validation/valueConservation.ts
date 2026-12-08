/**
 * V3 — value conservation, line by line.
 *
 * For every parsed set line, the numbers written in the source must be exactly accounted for by the
 * parsed fields (weight, reps, duration) plus the verbatim annotation/notes text:
 *   - no LOST values: every numeric token in the raw line is represented;
 *   - no INVENTED values: every parsed weight/reps/duration comes from a token in the raw line
 *     (or from a parenthetical annotation, e.g. "5 (45)" -> added weight 45), except a weight that is
 *     inherited on purpose ("67.5 x 10 / 5": the 5 continues at 67.5).
 */
import type { ParsedFile, ParsedSet, SetSegment } from "../importers/notes/types";
import { mkCheck, type Check } from "./types";

const tok = (s: string): string[] => s.match(/\d+(?:\.\d+)?/g) ?? [];
const norm = (n: number | string): string => String(Number(n));

type Bag = Map<string, number>;
const bag = (items: string[]): Bag => {
  const m: Bag = new Map();
  for (const i of items) m.set(norm(i), (m.get(norm(i)) ?? 0) + 1);
  return m;
};
const take = (b: Bag, k: string): boolean => {
  const n = b.get(k) ?? 0;
  if (n <= 0) return false;
  b.set(k, n - 1);
  return true;
};
const remainingList = (b: Bag): string[] => [...b.entries()].flatMap(([k, n]) => Array<string>(Math.max(0, n)).fill(k));

export interface ConservationViolation {
  file: string;
  line: number;
  raw: string;
  problem: string;
}

/** Group a set's segments into the written parts (a new part starts at any segment that isn't an "extra"). */
function partsOf(segments: SetSegment[]): SetSegment[][] {
  const parts: SetSegment[][] = [];
  for (const s of segments) {
    if (s.kind === "partial" || s.kind === "unresolved_extra" || s.samePartAsPrevious) {
      if (parts.length === 0) parts.push([s]);
      else parts.at(-1)!.push(s);
    } else parts.push([s]);
  }
  return parts;
}

const BARE_PART = /^\s*\d+(?:\.\d+)?(?:\s+[A-Za-z][A-Za-z\s'’.,!?]*)?\s*$/;

export function conservationViolationsForSet(file: string, set: ParsedSet): ConservationViolation[] {
  const v = (problem: string): ConservationViolation => ({ file, line: set.sourceLine, raw: set.raw, problem });
  const out: ConservationViolation[] = [];

  const rawBag = bag(tok(set.raw));
  // Plate-stack notation "6 + 25 x 10" → weight 6*45+25; raw contributes 6, 25, 10 (not 295).
  if (set.issues.some((i) => i.code === "plate_stack_45")) {
    const m = set.raw.match(/^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/i);
    if (m) {
      const plates = Number(m[1]);
      const bonus = Number(m[2]);
      const reps = Number(m[3]);
      const total = plates * 45 + bonus;
      const seg = set.segments[0];
      if (!seg || seg.weight !== total || seg.reps !== reps) {
        out.push(v(`plate-stack interpretation mismatch (expected ${total}×${reps})`));
      }
      for (const t of [plates, bonus, reps]) {
        if (!take(rawBag, norm(t))) out.push(v(`plate-stack number ${t} missing from raw`));
      }
      const left = remainingList(rawBag);
      if (left.length) out.push(v(`numbers in the raw line not represented by any field: ${left.join(", ")}`));
      return out;
    }
  }

  const annTokens = set.annotations.flatMap(tok);
  const noteOnlyTokens = set.notes.filter((n) => !set.annotations.includes(n)).flatMap(tok);

  // 1. annotation / trailing-note tokens must exist in the raw line
  for (const t of [...annTokens, ...noteOnlyTokens]) {
    if (!take(rawBag, norm(t))) out.push(v(`annotation/note number ${t} is not in the raw line`));
  }
  const annPool = bag(annTokens);


  // 2. fields must be drawn from raw tokens
  const consume = (value: number | string, what: string): void => {
    const k = norm(value);
    if (take(rawBag, k)) return;
    if (take(annPool, k)) return; // sourced from a parenthetical annotation (e.g. Failure (13), 5 (45))
    out.push(v(`${what} ${value} is not in the raw line (value invented?)`));
  };

  for (const part of partsOf(set.segments)) {
    const first = part[0]!;
    // reps (a shared "N each" may apply to several same-part segments with only one N written)
    const seenReps = new Set<string>();
    for (const s of part) {
      if (s.reps === null) continue;
      const k = norm(s.reps);
      if (take(rawBag, k)) { seenReps.add(k); continue; }
      if (s.samePartAsPrevious && seenReps.has(k)) continue;
      if (take(annPool, k)) continue;
      out.push(v(`reps ${s.reps} is not in the raw line (value invented?)`));
    }
    // duration: m:ss pair, or plain seconds
    if (first.durationSeconds !== null) {
      const secs = first.durationSeconds;
      let done = false;
      const m = Math.floor(secs / 60);
      const r = secs % 60;
      if (m > 0 && rawBag.has(norm(m)) && (rawBag.get(norm(m)) ?? 0) > 0 && (rawBag.get(norm(r)) ?? 0) > 0) {
        take(rawBag, norm(m));
        take(rawBag, norm(r));
        done = true;
      }
      if (!done) consume(secs, "duration seconds");
    }
    // weight: each written weight in the part (drop/range segments include a second weight)
    const bare = BARE_PART.test(first.raw) || /^x\s*\d/i.test(first.raw.trim());
    const inherited = bare && set.issues.some((i) => i.code === "continuation_inherited_weight");
    const fromAnnotation = bare && first.weightKind === "added";
    if (inherited) {
      /* bare "/ 5" inherited the previous weight — not re-written */
    } else if (fromAnnotation) {
      const k = norm(first.weight!);
      if (!annTokens.map(norm).includes(k)) out.push(v(`added weight ${first.weight} is not in any annotation`));
    } else {
      const seenW = new Set<string>();
      for (const s of part) {
        if (s.weight === null) continue;
        // same-part rest-pause reuses the first weight; only consume distinct written weights
        const k = norm(s.weight);
        if (seenW.has(k) && s.samePartAsPrevious) continue;
        seenW.add(k);
        consume(s.weight, "weight");
      }
    }
  }

  // 3. nothing may be left over
  const left = remainingList(rawBag);
  // "25 x 2 (… 25 each side)": the 2 means both sides and is not a stored field after reinterpretation.
  if (set.issues.some((i) => i.code === "each_side_reps")) {
    const sideCount = String(set.segments.filter((g) => g.side).length || 2);
    const idx = left.indexOf(sideCount);
    if (idx >= 0) left.splice(idx, 1);
  }
  if (left.length) out.push(v(`numbers in the raw line not represented by any field: ${left.join(", ")}`));
  return out;
}

export function conservationViolations(parsed: ParsedFile): ConservationViolation[] {
  const out: ConservationViolation[] = [];
  for (const s of parsed.sessions) {
    for (const ex of s.exercises) {
      const byLine = new Map<number, ParsedSet[]>();
      for (const set of ex.sets) byLine.set(set.sourceLine, [...(byLine.get(set.sourceLine) ?? []), set]);
      for (const [line, sets] of byLine) {
        const first = sets[0]!;
        if (first.expandedFrom) {
          // shorthand: N rows each with `reps`; raw numbers must be {reps, N[, total]}
          const raw = bag(tok(first.raw));
          const rows = sets.length;
          const reps = first.segments[0]?.reps;
          const ok1 = take(raw, norm(rows));
          const ok2 = reps !== null && reps !== undefined && take(raw, norm(reps));
          const left = remainingList(raw);
          const totalOk = left.length === 0 || (left.length === 1 && reps != null && Number(left[0]) === rows * reps);
          if (!ok1 || !ok2 || !totalOk)
            out.push({ file: parsed.fileName, line, raw: first.raw, problem: `shorthand expansion (${rows} rows × ${reps}) does not match the numbers written` });
          continue;
        }
        for (const set of sets) out.push(...conservationViolationsForSet(parsed.fileName, set));
      }
    }
  }
  return out;
}

export function checkValueConservation(parsed: ParsedFile): Check[] {
  const violations = conservationViolations(parsed);
  let sets = 0;
  for (const s of parsed.sessions) for (const e of s.exercises) sets += e.sets.length;
  return [
    mkCheck("V3.value_conservation", "file", parsed.fileName, 0, violations.length, {
      message:
        "Every number written on a set line is represented exactly once by parsed fields or verbatim annotations, and no parsed value is absent from the line.",
      details: { setRowsChecked: sets, firstViolations: violations.slice(0, 25) },
    }),
  ];
}
