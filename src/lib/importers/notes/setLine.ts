import { classifyAnnotationText } from "./annotations";
import type {
  Grip,
  ParseIssue,
  ParsedSet,
  SegmentKind,
  Side,
  SetSegment,
  WeightKind,
} from "./types";

const NUM = String.raw`\d+(?:\.\d+)?`;

export type SetLineResult =
  | { status: "parsed"; sets: ParsedSet[] }
  | { status: "unparsed"; reason: string }
  | { status: "not_set_like" };

/** A line "looks like" a set when it starts with a number, "Body", or a bare "x <number>". */
export function looksLikeSetLine(text: string): boolean {
  const t = text.trim();
  return /^(\d|body\b|x\s*\d)/i.test(t) || /^\d+(?:\.\d+)?\s*-\s*\d+/.test(t);
}

function cleanText(raw: string): string {
  return raw
    .replace(/×/g, "x")
    .replace(/(\d)x(\d)/gi, "$1 x $2") // "10x 10" / "10x10" → "10 x 10"
    .replace(/\bx\s+x\b/gi, "x") // "16 x x 10" → "16 x 10"
    .replace(/[“”"]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

interface PartResult {
  segments: SetSegment[];
  trailTexts: string[];
  issues: ParseIssue[];
  /** true when this part was a bare number (inherits weight in a chain) */
  bare: boolean;
}

const PULLUP_GRIPS = new Set(["underhand", "overhand", "mixed", "under", "over"]);
const WEIGHT_MODIFIER_WORDS = new Set<string>([]);
/** Abs / bodyweight variation after a rep count: "25 x knee", "25 x left oblique". */
const ABS_VARIATION_RE = /^(knee|straight leg|left oblique|right oblique|oblique)$/i;

function emptySegment(partial: Partial<SetSegment>, raw: string): SetSegment {
  return {
    kind: "main",
    weight: null,
    weightKind: "unknown",
    reps: null,
    side: null,
    durationSeconds: null,
    grip: null,
    isFailure: false,
    raw,
    ...partial,
  };
}

function toSeconds(mmss: string): number {
  const [m, s] = mmss.split(":");
  return Number(m) * 60 + Number(s);
}

function gripFromText(text: string): Grip | null {
  if (/\b(hammer|h)\b/i.test(text)) return "hammer";
  if (/\b(normal|n)\b/i.test(text)) return "normal";
  return null;
}

/**
 * Reps logged per hand: "8L" = 8 reps left, "6R" = 6 reps right (confirmed by the user, 2026-12-04:
 * "14 x 8L x 6R / 10 x 6R" = left 14 x 8, right 14 x 6 at the same weight, then right 10 x 6 as a drop).
 * The letter is removed before parsing and applied to the segments in order.
 */
function parsePart(part: string): PartResult | null {
  const sides: Side[] = [];
  const stripped = part.replace(/(\d+(?:\.\d+)?)\s*([LR])\b/gi, (_m, n: string, l: string) => {
    sides.push(l.toUpperCase() === "L" ? "left" : "right");
    return n;
  });
  const result = parsePartCore(stripped);
  if (!result || sides.length === 0) return result;
  if (sides.length !== result.segments.length) {
    result.issues.push({
      code: "side_count_mismatch",
      severity: "warning",
      message: `Found ${sides.length} hand-specific rep count(s) but ${result.segments.length} segment(s); sides not applied.`,
    });
    return result;
  }
  result.segments.forEach((seg, i) => {
    seg.side = sides[i]!;
    seg.raw = part.trim(); // keep the original wording, including the L/R letters
  });
  // Same weight, other hand = more reps in the same set (continuation), not an unresolved third number.
  const first = result.segments[0]!;
  for (let i = 1; i < result.segments.length; i++) {
    const seg = result.segments[i]!;
    if ((seg.kind === "unresolved_extra" || seg.kind === "continuation") && seg.side !== null && seg.side !== result.segments[i - 1]!.side && seg.weight === first.weight) {
      seg.kind = "continuation";
      seg.samePartAsPrevious = true;
    }
    if (seg.side !== null && i > 0) seg.samePartAsPrevious = true;
  }
  if (result.segments.every((seg) => seg.side !== null)) {
    result.issues = result.issues.filter((x) => x.code !== "ambiguous_extra_reps");
  }
  return result;
}

function parsePartCore(part: string): PartResult | null {
  let p = part.trim();
  const issues: ParseIssue[] = [];
  if (!p) return null;

  // Typo: "14 z 10" (z is next to x on the keyboard). Corrected but flagged.
  if (/^\d+(?:\.\d+)?\s*z\s*\d/i.test(p)) {
    p = p.replace(/z/i, "x");
    issues.push({
      code: "typo_z_for_x",
      severity: "info",
      message: 'Interpreted "z" as "x" (typo accepted).',
    });
  }

  // "45 Sec x 100" => 45 seconds at weight 100
  let m = p.match(new RegExp(`^(\\d+)\\s*sec(?:onds?)?\\s*x\\s*(${NUM})$`, "i"));
  if (m) {
    return {
      segments: [
        emptySegment(
          { weight: Number(m[2]), weightKind: "external", durationSeconds: Number(m[1]) },
          part,
        ),
      ],
      trailTexts: [],
      issues,
      bare: false,
    };
  }
  // "30 Sec Right 80"
  m = p.match(new RegExp(`^(\\d+)\\s*sec(?:onds?)?\\s*(right|left)\\s*(${NUM})$`, "i"));
  if (m) {
    return {
      segments: [
        emptySegment(
          { weight: Number(m[3]), weightKind: "external", durationSeconds: Number(m[1]) },
          part,
        ),
      ],
      trailTexts: [`${m[2]} side`],
      issues,
      bare: false,
    };
  }
  // "60 seconds underhand" (dead hang): duration, grip noted
  m = p.match(/^(\d+)\s*seconds?\s*(.*)$/i);
  if (m) {
    return {
      segments: [emptySegment({ durationSeconds: Number(m[1]), weightKind: "bodyweight" }, part)],
      trailTexts: m[2] ? [m[2]] : [],
      issues,
      bare: false,
    };
  }

  // Weight-first: "35 x 14", "Body x 10", "47.5 x 2 x 3", "225 x 2 + 1"
  m = p.match(new RegExp(`^(${NUM}|body)\\s*x\\s*(.*)$`, "i"));
  if (m) {
    const a = m[1]!;
    const rest = m[2] ?? "";
    const rm = rest.match(
      new RegExp(
        `^(${NUM}:\\d{2}|${NUM}|max|failure|fail|body|underhand|overhand|mixed|under|over|partner|knee|straight leg|left oblique|right oblique|hold)?((?:\\s*x\\s*${NUM}p?)*)\\s*(?:\\+\\s*(${NUM}))?\\s*(.*)$`,
        "i",
      ),
    );
    if (!rm) return null;
    const token = (rm[1] ?? "").toLowerCase();
    const extras = rm[2] ?? "";
    const plus = rm[3];
    const trail = (rm[4] ?? "").trim();
    let trailTexts = trail ? [trail] : [];
    const segs: SetSegment[] = [];
    const aIsBody = a.toLowerCase() === "body";
    let weight: number | null = aIsBody ? null : Number(a);
    let weightKind: WeightKind = aIsBody ? "bodyweight" : "external";
    let baseSeg: SetSegment;

    if (!token && /^[NH]$/i.test(trail) && !aIsBody) {
      // "10 x N": reps then grip letter (user-confirmed for dips). No weight is logged.
      baseSeg = emptySegment({ weight: null, weightKind: "unknown", reps: Number(a) }, part);
      issues.push({
        code: "reps_with_grip_letter",
        severity: "info",
        message: `Read "${part.trim()}" as ${a} reps with grip "${trail.toUpperCase()}" (no weight).`,
      });
    } else if (!token && ABS_VARIATION_RE.test(trail)) {
      baseSeg = emptySegment({ weight: null, weightKind: "bodyweight", reps: Number(a) }, part);
      trailTexts = [trail];
    } else if (!token) {
      baseSeg = emptySegment({ weight, weightKind, reps: null }, part);
      issues.push({
        code: "missing_reps",
        severity: "info",
        message: "No repetition count was logged for this entry (kept as written).",
      });
    } else if (token === "body" && !aIsBody) {
      // "10 x body" => 10 bodyweight reps
      baseSeg = emptySegment({ weight: null, weightKind: "bodyweight", reps: Number(a) }, part);
    } else if (PULLUP_GRIPS.has(token) && !aIsBody) {
      // "10 x underhand" => 10 bodyweight reps (pull-up grip noted)
      baseSeg = emptySegment({ weight: null, weightKind: "bodyweight", reps: Number(a) }, part);
      trailTexts.push(token);
    } else if (token === "partner") {
      // "40 x partner" / "30 x partner (12-11-10)": partner-assisted ladder at this weight.
      // Reps come from a ladder annotation when present; otherwise left null.
      baseSeg = emptySegment({ weight, weightKind, reps: null }, part);
      trailTexts.push("partner");
    } else if (ABS_VARIATION_RE.test(token) || ABS_VARIATION_RE.test(trail)) {
      // "25 x knee" / "25 x straight leg": first number is reps, variation is the movement.
      const variation = ABS_VARIATION_RE.test(token) ? token : trail;
      baseSeg = emptySegment({ weight: null, weightKind: "bodyweight", reps: Number(a) }, part);
      trailTexts.push(variation);
      if (!ABS_VARIATION_RE.test(token) && trail) {
        // trail was consumed as the variation; clear so it is not double-noted
      }
    } else if (token === "hold") {
      // "105 x hold": isometric hold at this weight; no rep count.
      baseSeg = emptySegment({ weight, weightKind, reps: null }, part);
      trailTexts.push("hold");
      issues.push({
        code: "isometric_hold",
        severity: "info",
        message: `Isometric hold at ${a}; no rep count written.`,
      });
    } else if (WEIGHT_MODIFIER_WORDS.has(token)) {
      baseSeg = emptySegment({ weight, weightKind, reps: null }, part);
      trailTexts.push(token);
      issues.push({
        code: "needs_review_modifier_instead_of_reps",
        severity: "info",
        message: `"${token}" was logged where reps are expected.`,
      });
    } else if (token === "max" || token === "failure" || token === "fail") {
      baseSeg = emptySegment({ weight, weightKind, reps: null, isFailure: true }, part);
    } else if (token.includes(":")) {
      baseSeg = emptySegment({ weight, weightKind, durationSeconds: toSeconds(token) }, part);
    } else {
      baseSeg = emptySegment({ weight, weightKind, reps: Number(token) }, part);
    }
    segs.push(baseSeg);

    for (const em of extras.matchAll(new RegExp(`x\\s*(${NUM})(p?)`, "gi"))) {
      const isPartial = em[2]?.toLowerCase() === "p";
      segs.push(
        emptySegment(
          {
            // User (2026-12-04): a third number is more reps in the same set (rest-pause / another bout).
            // Partials ("5p") stay partial. Resolved rather than left unresolved.
            kind: isPartial ? "partial" : "continuation",
            weight: baseSeg.weight,
            weightKind: baseSeg.weightKind,
            reps: Number(em[1]),
            samePartAsPrevious: true,
          },
          part,
        ),
      );
      if (!isPartial) {
        issues.push({
          code: "rest_pause_extra",
          severity: "info",
          message: 'Extra "x N" treated as more reps at the same weight in the same set (rest-pause / second bout).',
        });
      }
    }
    if (plus) {
      segs.push(
        emptySegment(
          {
            kind: "continuation",
            weight: baseSeg.weight,
            weightKind: baseSeg.weightKind,
            reps: Number(plus),
            samePartAsPrevious: true,
          },
          part,
        ),
      );
      issues.push({
        code: "plus_reps",
        severity: "info",
        message: 'Extra reps written as "+ N" treated as more reps in the same set (often assisted/forced).',
      });
    }
    return { segments: segs, trailTexts, issues, bare: false };
  }

  // Missing weight: "x 4" — bare so a chain like "210 x 4 x 4 / x 4" inherits the previous weight.
  m = p.match(new RegExp(`^x\\s*(${NUM})$`, "i"));
  if (m) {
    return {
      segments: [emptySegment({ reps: Number(m[1]) }, part)],
      trailTexts: [],
      issues,
      bare: true,
    };
  }

  // Weight with unit only (e.g. "50lbs" in a ladder)
  m = p.match(new RegExp(`^(${NUM})\\s*lbs?$`, "i"));
  if (m) {
    return {
      segments: [emptySegment({ weight: Number(m[1]), weightKind: "external" }, part)],
      trailTexts: [],
      issues,
      bare: true,
    };
  }

  // Bare time e.g. "2:54"
  m = p.match(/^(\d+):(\d{2})$/);
  if (m) {
    return {
      segments: [emptySegment({ durationSeconds: toSeconds(p) }, part)],
      trailTexts: [],
      issues,
      bare: true,
    };
  }

  // Bare number (reps only). Optional alphabetic trail ("10 N").
  m = p.match(new RegExp(`^(${NUM})(?:\\s+([A-Za-z][A-Za-z\\s'’.,!?]*))?$`));
  if (m) {
    return {
      segments: [emptySegment({ reps: Number(m[1]) }, part)],
      trailTexts: m[2] ? [m[2]] : [],
      issues,
      bare: true,
    };
  }

  // "Body x" with nothing else, or bare "Body"
  if (/^body\s*x?$/i.test(p)) {
    issues.push({
      code: "missing_reps",
      severity: "warning",
      message: "No repetition count was logged for this entry.",
    });
    return {
      segments: [emptySegment({ weightKind: "bodyweight" }, part)],
      trailTexts: [],
      issues,
      bare: false,
    };
  }

  return null;
}

function comparableWeight(seg: SetSegment): number | null {
  if (seg.weightKind === "bodyweight") return 0;
  return seg.weight;
}

/**
 * Parses a single logged set line. One line normally yields one ParsedSet; shorthand such as
 * "10 x (5 sets)" is expanded into explicit sets (flagged, with the raw text preserved).
 */
export function parseSetLine(rawLine: string, sourceLine: number): SetLineResult {
  const original = rawLine;
  let text = cleanText(rawLine);
  // Typo: "8,x 10" → "8 x 10"
  if (/\d,\s*x\s*\d/i.test(text)) {
    text = text.replace(/(\d),\s*x\s*/gi, "$1 x ");
  }
  if (!looksLikeSetLine(text) && !/^\d+(?:\.\d+)?\s*-\s*\d+/.test(text)) return { status: "not_set_like" };

  // "6 + 25 x 10" on plate-loaded machines (user 2026-12-04): N plates of 45 lb + M lb, for R reps.
  // Weight stored as the total lb (N*45 + M); raw text kept. Only this additive plate form is expanded.
  const plateAdd = text.match(new RegExp(`^(${NUM})\\s*\\+\\s*(${NUM})\\s*x\\s*(${NUM})\\s*$`, "i"));
  if (plateAdd) {
    const plates = Number(plateAdd[1]);
    const bonus = Number(plateAdd[2]);
    const reps = Number(plateAdd[3]);
    const total = plates * 45 + bonus;
    return {
      status: "parsed",
      sets: [
        {
          sourceLine,
          raw: original.trim(),
          segments: [
            emptySegment({ weight: total, weightKind: "external", reps }, original.trim()),
          ],
          setType: "working",
          tags: [],
          notes: [`${plates} plates × 45 lb + ${bonus} lb`],
          annotations: [],
          issues: [
            {
              code: "plate_stack_45",
              severity: "info",
              message: `Interpreted as ${plates}×45 lb + ${bonus} lb = ${total} lb × ${reps} reps.`,
            },
          ],
        },
      ],
    };
  }

  // "60 - 40 (4 each)" = weight A then weight B, N reps each (drop if B < A). Trailing text may be more sets.
  const rangeEach = text.match(
    new RegExp(`^(${NUM})\\s*-\\s*(${NUM})\\s*\\(\\s*(${NUM})\\s*each\\s*\\)\\s*(.*)$`, "i"),
  );
  if (rangeEach) {
    const a = Number(rangeEach[1]);
    const b = Number(rangeEach[2]);
    const n = Number(rangeEach[3]);
    const rest = (rangeEach[4] ?? "").trim();
    const kind = b < a ? "drop" : b > a ? "continuation" : "continuation";
    const rangeText = `${a} - ${b} (${n} each)`;
    const sets: ParsedSet[] = [
      {
        sourceLine,
        raw: rangeText,
        segments: [
          emptySegment({ weight: a, weightKind: "external", reps: n }, rangeText),
          emptySegment({ kind, weight: b, weightKind: "external", reps: n, samePartAsPrevious: true }, rangeText),
        ],
        setType: kind === "drop" ? "drop" : "working",
        tags: [],
        notes: [],
        annotations: [],
        issues: [
          {
            code: "range_each",
            severity: "info",
            message: `Interpreted "${rangeEach[1]} - ${rangeEach[2]} (${n} each)" as ${a}×${n} then ${b}×${n}.`,
          },
        ],
      },
    ];
    if (rest) {
      const more = parseSetLine(rest, sourceLine);
      if (more.status === "parsed") {
        for (const ms of more.sets) {
          // Do not set expandedFrom — that flag is reserved for "(N sets)" shorthand.
          ms.issues.push({
            code: "range_each_trailing",
            severity: "info",
            message: `Trailing set data after the range was parsed separately: "${rest}".`,
          });
          sets.push(ms);
        }
      }
    }
    return { status: "parsed", sets };
  }

  // "40 x partner" / "30 x partner (12-11-10)": partner-assisted set(s) at this weight.
  const partner = text.match(new RegExp(`^(${NUM})\\s*x\\s*partner\\s*(?:\\(([^)]*)\\))?\\s*$`, "i"));
  if (partner) {
    const w = Number(partner[1]);
    const ladder = (partner[2] ?? "").trim();
    const repsList = ladder
      ? ladder.split("-").map((x) => x.trim()).filter((x) => /^\d+(?:\.\d+)?$/.test(x)).map(Number)
      : [];
    const mk = (reps: number | null, note: string): ParsedSet => ({
      sourceLine,
      raw: original.trim(),
      segments: [emptySegment({ weight: w, weightKind: "external", reps }, original.trim())],
      setType: "working",
      tags: ["partner_assisted"],
      notes: note ? [note] : [],
      annotations: ladder ? [ladder] : [],
      issues: [
        {
          code: "partner_assisted_set",
          severity: "info",
          message: repsList.length
            ? `Partner-assisted ladder at ${w}: reps ${repsList.join("-")}.`
            : `Partner-assisted set at ${w}; rep count not written.`,
        },
      ],
    });
    if (repsList.length) return { status: "parsed", sets: repsList.map((r) => mk(r, ladder)) };
    return { status: "parsed", sets: [mk(null, "partner")] };
  }

  // --- Shorthand expansions (explicitly stated set counts only) ---
  const expand = (reps: number, count: number): SetLineResult => {
    const sets: ParsedSet[] = [];
    for (let i = 0; i < count; i++) {
      sets.push({
        sourceLine,
        raw: original.trim(),
        segments: [emptySegment({ reps }, original.trim())],
        setType: "working",
        tags: [],
        notes: [],
        annotations: [],
        issues: [
          {
            code: "expanded_shorthand",
            severity: "info",
            message: `Expanded from "${original.trim()}" (${count} sets of ${reps}).`,
          },
        ],
        expandedFrom: original.trim(),
      });
    }
    return { status: "parsed", sets };
  };

  let sh = text.match(/^(\d+)\s*x\s*\(\s*(\d+)\s*sets?\s*\)$/i);
  if (sh) return expand(Number(sh[1]), Number(sh[2]));
  sh = text.match(/^(\d+)\s*x\s*(\d+)\s*\(\s*sets?\s*\)$/i);
  if (sh) return expand(Number(sh[1]), Number(sh[2]));
  sh = text.match(/^(\d+)\s*x\s*(\d+)\s*\(\s*(\d+)\s*total\s*\)$/i);
  if (sh && Number(sh[1]) * Number(sh[2]) === Number(sh[3])) {
    return expand(Number(sh[1]), Number(sh[2]));
  }
  sh = text.match(/^(\d+)\s*total\s*\(\s*(\d+)\s*sets?\s*of\s*(\d+)\s*\)$/i);
  if (sh && Number(sh[2]) * Number(sh[3]) === Number(sh[1])) {
    return expand(Number(sh[3]), Number(sh[2]));
  }

  // Ladder shorthand "50lbs / 2:54" (weight + time to complete) is one segment, not a chain
  const ladder = text.match(new RegExp(`^(${NUM})\\s*lbs?\\s*/\\s*(\\d+):(\\d{2})$`, "i"));
  if (ladder) {
    const seg = emptySegment(
      {
        weight: Number(ladder[1]),
        weightKind: "external",
        durationSeconds: Number(ladder[2]) * 60 + Number(ladder[3]),
      },
      original.trim(),
    );
    return {
      status: "parsed",
      sets: [
        {
          sourceLine,
          raw: original.trim(),
          segments: [seg],
          setType: "working",
          tags: [],
          notes: [],
          annotations: [],
          issues: [
            {
              code: "timed_ladder",
              severity: "info",
              message: "Weight with a completion time (e.g. 10-9-8 ladder).",
            },
          ],
        },
      ],
    };
  }

  // --- Extract parenthetical annotations (kept verbatim) ---
  const annotations: string[] = [];
  // "H/N" or "N/H" = alternating grips; must not be read as a chain separator
  text = text.replace(/\s+([HN])\/([HN])\b/gi, (_m, a: string, b: string) => {
    annotations.push(`${a.toUpperCase()}/${b.toUpperCase()} grips (alternating)`);
    return " ";
  });
  text = text
    .replace(/\(([^)]*)\)/g, (_m, inner: string) => {
      annotations.push(inner.trim());
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  // An unbalanced "(" with trailing text: keep the remainder as an annotation
  const openIdx = text.indexOf("(");
  if (openIdx >= 0) {
    annotations.push(text.slice(openIdx + 1).trim());
    text = text.slice(0, openIdx).trim();
  }
  if (!text) return { status: "unparsed", reason: "Only annotations, no set data" };

  // --- Chain split (drop sets / continuations): "/" or "->" ---
  const rawParts = text.split(/\s*(?:\/|->)\s*/).filter((s) => s.length > 0);
  if (rawParts.length === 0) return { status: "unparsed", reason: "Empty after splitting" };

  const parts: PartResult[] = [];
  for (const rp of rawParts) {
    const r = parsePart(rp);
    if (!r) return { status: "unparsed", reason: `Could not interpret "${rp}"` };
    parts.push(r);
  }

  // "5 (45)", "10 (10lb)", "5 / 5 (35 lb)": a numeric annotation on bare-rep parts is ADDED weight
  // (confirmed convention). Applied before chain classification so the weights are comparable.
  let numericAnnotationUsed: string | null = null;
  const numericIdx = annotations.findIndex((a) => new RegExp(`^${NUM}\\s*(?:lbs?)?$`, "i").test(a));
  const hasFailure = parts.some((p) => p.segments.some((s) => s.isFailure));
  if (numericIdx >= 0 && !hasFailure) {
    const value = Number(annotations[numericIdx]!.match(new RegExp(NUM))![0]);
    const bareParts = parts.filter((p) => p.bare && p.segments.every((s) => s.weight === null && s.weightKind === "unknown"));
    if (bareParts.length > 0) {
      for (const bp of bareParts) for (const s of bp.segments) { s.weight = value; s.weightKind = "added"; }
      numericAnnotationUsed = annotations[numericIdx]!;
    }
  }

  const issues: ParseIssue[] = parts.flatMap((p) => p.issues);
  // (the per-hand info note is added once for the whole set, after the segments are assembled)
  const segments: SetSegment[] = [];
  const trailTexts: string[] = parts.flatMap((p) => p.trailTexts);

  parts.forEach((part, idx) => {
    const partSegs = part.segments.map((s) => ({ ...s }));
    if (idx === 0) {
      segments.push(...partSegs);
      return;
    }
    const prev = segments.filter((s) => s.kind !== "partial" && s.kind !== "unresolved_extra").at(-1) ??
      segments.at(-1)!;
    const first = partSegs[0]!;

    // Bare reps after a weighted segment inherit the previous weight ("67.5 x 10 / 5")
    if (part.bare && first.weight === null && first.durationSeconds === null && prev.weight !== null) {
      first.weight = prev.weight;
      first.weightKind = prev.weightKind;
      issues.push({
        code: "continuation_inherited_weight",
        severity: "info",
        message: "Reps after a slash with no weight were treated as more reps at the previous weight.",
      });
    } else if (part.bare && first.weightKind === "unknown" && prev.weightKind === "bodyweight") {
      first.weightKind = "bodyweight";
    }

    const a = comparableWeight(prev);
    const b = comparableWeight(first);
    let kind: SegmentKind;
    if (a === null && b === null && part.bare && prev.reps !== null && first.reps !== null) {
      // "10 / 5" with no weights anywhere: more reps in the same set
      kind = "continuation";
    } else if (a === null || b === null) {
      kind = "unresolved_chain";
      issues.push({
        code: "chain_missing_weight",
        severity: "warning",
        message: "Chained segment has no comparable weight; classification needs review.",
      });
    } else if (b < a) kind = "drop";
    else if (b === a) kind = "continuation";
    else {
      // User (2026-12-04): interpret ascending chains (pyramids / up-sets) as more work in the same set.
      kind = "continuation";
      issues.push({
        code: "ascending_chain",
        severity: "info",
        message: "Weight increased within a chained set; treated as a progression/continuation, not a drop.",
      });
    }
    first.kind = kind;
    segments.push(...partSegs);
  });

  // --- Numeric annotations: "5 (45)" / "10 (10lb)" => added weight; "Max (23)" => reps ---
  const remainingAnnotations: string[] = [];
  let usedNumericAnnotation = false;
  for (const ann of annotations) {
    if (numericAnnotationUsed !== null && ann === numericAnnotationUsed) continue;
    const na = ann.match(new RegExp(`^(${NUM})\\s*(?:lbs?)?$`, "i"));
    if (na && !usedNumericAnnotation) {
      const value = Number(na[1]);
      const failureSeg = segments.find((s) => s.isFailure && s.reps === null);
      const bareSegs = segments.filter((s) => s.weight === null && s.weightKind === "unknown");
      if (failureSeg) {
        failureSeg.reps = value;
        usedNumericAnnotation = true;
        continue;
      }
      if (bareSegs.length > 0) {
        for (const s of bareSegs) {
          s.weight = value;
          s.weightKind = "added";
        }
        usedNumericAnnotation = true;
        continue;
      }
    }
    remainingAnnotations.push(ann);
  }

  // "25 x 2 (50 total, 25 each side)" → 25 reps per side (bodyweight abs style when first≈each-side).
  const eachSideAnn = annotations.find((a) => /\beach\s+side\b/i.test(a));
  if (eachSideAnn) {
    const each = eachSideAnn.match(new RegExp(`(${NUM})\s*each\s*side`, "i"));
    const per = each ? Number(each[1]) : segments[0]?.weight;
    if (per !== null && per !== undefined && segments.length === 1) {
      const first = segments[0]!;
      first.weight = null;
      first.weightKind = "bodyweight";
      first.reps = per;
      first.side = "left";
      segments.push(
        emptySegment(
          { kind: "continuation", weight: null, weightKind: "bodyweight", reps: per, side: "right", samePartAsPrevious: true },
          first.raw,
        ),
      );
      issues.push({
        code: "each_side_reps",
        severity: "info",
        message: `Interpreted as ${per} reps per side (left then right).`,
      });
    }
  } else if (annotations.some((a) => /\btotal\b/i.test(a))) {
    issues.push({
      code: "total_annotation",
      severity: "info",
      message: 'Line includes a "total" annotation; counted from the written set formula when it matches.',
    });
  }

  // Resolve bare/unknown weight kinds only via annotations; leave the rest "unknown"
  const classified = classifyAnnotationText([...remainingAnnotations, ...trailTexts]);

  // Grip: apply to segments (per-segment grip from their own raw text first)
  for (const s of segments) {
    const g = gripFromText(s.raw.replace(new RegExp(NUM, "g"), " "));
    if (g) s.grip = g;
  }
  if (classified.grip && segments.every((s) => s.grip === null)) {
    for (const s of segments) s.grip = classified.grip;
  }

  const anyDrop = segments.some((s) => s.kind === "drop");
  const anyFailure = segments.some((s) => s.isFailure);
  const setType = anyDrop ? "drop" : anyFailure ? "failure" : "working";

  const needsWeightKindNote = segments.some((s) => s.weightKind === "unknown" && s.reps !== null);
  if (needsWeightKindNote) {
    issues.push({
      code: "bare_reps",
      severity: "info",
      message:
        "Only a rep count was logged (no weight). Bodyweight vs. weight will be resolved from the exercise.",
    });
  }

  if (segments.some((s) => s.side !== null)) {
    issues.push({
      code: "side_specific_reps",
      severity: "info",
      message: `Reps logged per hand: ${segments.map((s) => `${s.reps} (${s.side ?? "both"})`).join(", ")}.`,
    });
  }

  return {
    status: "parsed",
    sets: [
      {
        sourceLine,
        raw: original.trim(),
        segments,
        setType,
        tags: classified.tags,
        notes: classified.notes,
        annotations,
        issues,
      },
    ],
  };
}
