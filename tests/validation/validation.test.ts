import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseNotesFile } from "@/lib/importers/notes";
import type { ParsedFile } from "@/lib/importers/notes/types";
import { runCensus, splitPhysicalLines, rebuildFile } from "@/lib/validation/census";
import { validateAll, validateFile, type FileInput } from "@/lib/validation/reconcile";
import { conservationViolations } from "@/lib/validation/valueConservation";
import { buildBaseline, compareBaseline, type Baseline } from "@/lib/validation/baseline";

// Entirely synthetic fixture — no personal data.
const FIXTURE = [
  "March 3 2025",
  "Monday",
  "Chest, Triceps",
  "",
  "Bench Press",
  "135 x 10",
  "185 x 8",
  "225 x 5 x 2",
  "",
  "Cable Fly",
  "30 x 12 / 20 x 8",
  "10 x (3 sets)",
  "",
  "March 5 2025",
  "Wednesday",
  "Back, Biceps",
  "",
  "Pull Up",
  "Body x 10",
  "",
].join("\n");

function inputFor(text: string, name = "datasheet-1.txt"): FileInput {
  const buffer = Buffer.from(text, "utf8");
  return { fileName: name, buffer, parsed: parseNotesFile(name, text) };
}

const failing = (checks: { status: string; code: string }[]) => checks.filter((c) => c.status === "fail").map((c) => c.code);

describe("validation on a clean synthetic fixture", () => {
  it("passes every check", () => {
    const { checks } = validateFile(inputFor(FIXTURE));
    expect(failing(checks)).toEqual([]);
  });

  it("census finds the expected dates, sessions and rows independently", () => {
    const c = runCensus("f.txt", Buffer.from(FIXTURE));
    expect(c.dates.length).toBe(2);
    // 3 bench + 1 fly + 3 expanded + 1 pull-up
    expect(c.expectedSetRows).toBe(8);
  });

  it("file rebuild is byte-identical (including CRLF and BOM)", () => {
    for (const text of [FIXTURE, FIXTURE.replace(/\n/g, "\r\n"), "\uFEFF" + FIXTURE]) {
      const buf = Buffer.from(text, "utf8");
      const { lines, hasBom } = splitPhysicalLines(buf.toString("utf8"));
      expect(rebuildFile(lines, hasBom).equals(buf)).toBe(true);
    }
  });
});

describe("mutation tests: the validators must detect corruption", () => {
  const clone = (p: ParsedFile): ParsedFile => structuredClone(p);

  it("detects a changed weight", () => {
    const input = inputFor(FIXTURE);
    const bad = clone(input.parsed);
    bad.sessions[0]!.exercises[0]!.sets[0]!.segments[0]!.weight = 140;
    expect(conservationViolations(bad).length).toBeGreaterThan(0);
    expect(failing(validateFile({ ...input, parsed: bad }).checks)).toContain("V3.value_conservation");
  });

  it("detects a changed rep count", () => {
    const input = inputFor(FIXTURE);
    const bad = clone(input.parsed);
    bad.sessions[0]!.exercises[0]!.sets[1]!.segments[0]!.reps = 9;
    expect(failing(validateFile({ ...input, parsed: bad }).checks)).toContain("V3.value_conservation");
  });

  it("detects a missing set", () => {
    const input = inputFor(FIXTURE);
    const bad = clone(input.parsed);
    bad.sessions[0]!.exercises[0]!.sets.pop();
    const f = failing(validateFile({ ...input, parsed: bad }).checks);
    expect(f.some((c) => c === "V2.set_rows" || c === "V2.data_set_lines" || c === "V1.class_sums_vs_parser")).toBe(true);
  });

  it("detects a missing session", () => {
    const input = inputFor(FIXTURE);
    const bad = clone(input.parsed);
    bad.sessions.pop();
    expect(failing(validateFile({ ...input, parsed: bad }).checks)).toContain("V2.sessions_vs_date_lines");
  });

  it("detects a changed date", () => {
    const input = inputFor(FIXTURE);
    const bad = clone(input.parsed);
    bad.sessions[1]!.isoDate = "2025-03-06";
    expect(failing(validateFile({ ...input, parsed: bad }).checks)).toContain("V4.dates_independent");
  });

  it("detects an invented segment", () => {
    const input = inputFor(FIXTURE);
    const bad = clone(input.parsed);
    const set = bad.sessions[0]!.exercises[0]!.sets[0]!;
    set.segments.push({ ...set.segments[0]!, kind: "drop" });
    expect(failing(validateFile({ ...input, parsed: bad }).checks)).toContain("V2.segments");
  });

  it("detects a source file whose bytes changed (baseline hash)", () => {
    const a = inputFor(FIXTURE);
    const b = inputFor(FIXTURE.replace("185 x 8", "185 x 9"));
    const va = validateAll([a]);
    const vb = validateAll([b]);
    const ba = buildBaseline([a], va.censuses, va.overlaps, "t");
    const bb = buildBaseline([b], vb.censuses, vb.overlaps, "t");
    expect(compareBaseline(ba, bb).length).toBeGreaterThan(0);
    expect(compareBaseline(ba, ba)).toEqual([]);
  });
});

describe("per-hand reps are kept, not dropped", () => {
  it("'14 x 8L x 6R / 10 x 6R' = left 14x8, right 14x6 (same weight), right 10x6 (drop)", () => {
    const text = ["March 3 2025", "Monday", "Chest", "", "Fly", "14 x 8L x 6R / 10 x 6R"].join("\n");
    const p = parseNotesFile("f.txt", text);
    const set = p.sessions[0]!.exercises[0]!.sets[0]!;
    expect(set.segments.map((s) => [s.kind, s.weight, s.reps, s.side])).toEqual([
      ["main", 14, 8, "left"],
      ["continuation", 14, 6, "right"],
      ["drop", 10, 6, "right"],
    ]);
    expect(set.setType).toBe("drop");
    expect(set.notes).toEqual([]);
    expect(set.issues.map((i) => i.code)).toContain("side_specific_reps");
    expect(failing(validateFile(inputFor(text)).checks)).toEqual([]);
  });
});

// ---- Real-data golden baseline (skipped when personal data isn't present) ----
const dir = path.resolve("data-samples");
const baselinePath = path.resolve("tests/golden/baseline.json");
const haveReal = fs.existsSync(dir) && fs.readdirSync(dir).some((f) => /^datasheet-\d+\.txt$/.test(f)) && fs.existsSync(baselinePath);

describe.skipIf(!haveReal)("real data vs golden baseline", () => {
  const names = haveReal
    ? fs.readdirSync(dir).filter((f) => /^datasheet-\d+\.txt$/.test(f)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    : [];
  const inputs = names.map((n) => {
    const buffer = fs.readFileSync(path.join(dir, n));
    return { fileName: n, buffer, parsed: parseNotesFile(n, buffer.toString("utf8")) } as FileInput;
  });
  const result = haveReal ? validateAll(inputs) : null;

  it("every reconciliation check passes", () => {
    expect(result!.report.checks.filter((c) => c.status === "fail").map((c) => `${c.code} ${c.scopeRef}`)).toEqual([]);
  });

  it("matches the committed baseline (hashes and counts)", () => {
    const expected = JSON.parse(fs.readFileSync(baselinePath, "utf8")) as Baseline;
    const actual = buildBaseline(inputs, result!.censuses, result!.overlaps, result!.report.parserVersion);
    expect(compareBaseline(expected, actual)).toEqual([]);
  });
});
