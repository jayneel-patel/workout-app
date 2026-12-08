import { describe, expect, it } from "vitest";
import { parseSetLine } from "../../src/lib/importers/notes";
import type { ParsedSet } from "../../src/lib/importers/notes";

function one(raw: string): ParsedSet {
  const r = parseSetLine(raw, 1);
  if (r.status !== "parsed") throw new Error(`not parsed: ${raw} (${r.status})`);
  expect(r.sets).toHaveLength(1);
  return r.sets[0]!;
}

describe("parseSetLine — plain sets", () => {
  it("parses weight x reps", () => {
    const s = one("35 x 14");
    expect(s.segments).toEqual([
      expect.objectContaining({ kind: "main", weight: 35, weightKind: "external", reps: 14 }),
    ]);
    expect(s.setType).toBe("working");
  });

  it("parses decimal weights", () => {
    const s = one("47.5 x 2");
    expect(s.segments[0]).toMatchObject({ weight: 47.5, reps: 2 });
  });

  it("keeps the raw text", () => {
    expect(one("  45 x 6 ").raw).toBe("45 x 6");
  });
});

describe("parseSetLine — drop sets and continuations (user-confirmed conventions)", () => {
  it('"47.5 x 2 / 35 x 10" is a two-segment drop set', () => {
    const s = one("47.5 x 2 / 35 x 10");
    expect(s.setType).toBe("drop");
    expect(s.segments.map((g) => [g.kind, g.weight, g.reps])).toEqual([
      ["main", 47.5, 2],
      ["drop", 35, 10],
    ]);
  });

  it("handles multi-segment drop chains", () => {
    const s = one("60 x 5 / 55 x 5 / 50 x 5 / 45 x 5 N");
    expect(s.setType).toBe("drop");
    expect(s.segments.map((g) => g.kind)).toEqual(["main", "drop", "drop", "drop"]);
  });

  it('"67.5 x 10 / 5" continues at the same weight (rest-pause)', () => {
    const s = one("67.5 x 10 / 5");
    expect(s.setType).toBe("working");
    expect(s.segments.map((g) => [g.kind, g.weight, g.reps])).toEqual([
      ["main", 67.5, 10],
      ["continuation", 67.5, 5],
    ]);
    expect(s.issues.map((i) => i.code)).toContain("continuation_inherited_weight");
  });

  it('"45 x 8 N -> 45 x 10 H" is a same-weight continuation with a grip switch', () => {
    const s = one("45 x 8 N -> 45 x 10 H");
    expect(s.segments.map((g) => [g.kind, g.grip, g.reps])).toEqual([
      ["main", "normal", 8],
      ["continuation", "hammer", 10],
    ]);
  });

  it("treats weight going UP inside a chain as a continuation (pyramid / up-set)", () => {
    const s = one("190 x 10 / 220 x 6");
    expect(s.segments[1]!.kind).toBe("continuation");
    expect(s.issues.map((i) => i.code)).toContain("ascending_chain");
    expect(s.setType).toBe("working");
  });

  it("treats Body as the lowest weight in a drop chain", () => {
    const s = one("135 x 5 / 90 x 5 / 45 x 5 / Body x 5");
    expect(s.segments.map((g) => g.kind)).toEqual(["main", "drop", "drop", "drop"]);
    expect(s.segments[3]).toMatchObject({ weightKind: "bodyweight", reps: 5 });
  });
});

describe("parseSetLine — third number conventions", () => {
  it('"90 x 10 x 5p" records partial reps', () => {
    const s = one("90 x 10 x 5p");
    expect(s.segments.map((g) => [g.kind, g.reps])).toEqual([
      ["main", 10],
      ["partial", 5],
    ]);
  });

  it('"60 x 12 x 2" is a rest-pause continuation (same weight, more reps)', () => {
    const s = one("60 x 12 x 2");
    expect(s.segments.map((g) => [g.kind, g.reps])).toEqual([
      ["main", 12],
      ["continuation", 2],
    ]);
    expect(s.issues.map((i) => i.code)).toContain("rest_pause_extra");
  });

  it('"100 x 8 + 2" keeps the +2 as more reps in the same set', () => {
    const s = one("100 x 8 + 2");
    expect(s.segments.map((g) => g.kind)).toEqual(["main", "continuation"]);
  });
});

describe("parseSetLine — bodyweight, added and incomplete entries", () => {
  it("Body x 10", () => {
    expect(one("Body x 10").segments[0]).toMatchObject({ weightKind: "bodyweight", reps: 10, weight: null });
  });
  it("10 x body", () => {
    expect(one("10 x body").segments[0]).toMatchObject({ weightKind: "bodyweight", reps: 10 });
  });
  it("10 x underhand = bodyweight reps", () => {
    const s = one("10 x underhand");
    expect(s.segments[0]).toMatchObject({ weightKind: "bodyweight", reps: 10 });
    expect(s.notes.join(" ")).toContain("underhand");
  });
  it('"5 (45)" and "10 (10lb)" are reps with ADDED weight', () => {
    expect(one("5 (45)").segments[0]).toMatchObject({ reps: 5, weight: 45, weightKind: "added" });
    expect(one("10 (10lb)").segments[0]).toMatchObject({ reps: 10, weight: 10, weightKind: "added" });
  });
  it('"5 / 5 (35 lb)" is two chunks of reps with 35 lb added', () => {
    const s = one("5 / 5 (35 lb)");
    expect(s.segments.map((g) => [g.kind, g.reps, g.weight, g.weightKind])).toEqual([
      ["main", 5, 35, "added"],
      ["continuation", 5, 35, "added"],
    ]);
  });
  it('"10 x N" is reps with a grip letter (dips), not weight', () => {
    const s = one("10 x N");
    expect(s.segments[0]).toMatchObject({ reps: 10, weight: null, grip: "normal" });
  });
  it("bare reps keep weight unknown (resolved later from exercise)", () => {
    const s = one("10");
    expect(s.segments[0]).toMatchObject({ reps: 10, weight: null, weightKind: "unknown" });
  });
  it("missing reps are NOT invented", () => {
    const s = one("137.5 x");
    expect(s.segments[0]).toMatchObject({ weight: 137.5, reps: null });
    expect(s.issues.map((i) => i.code)).toContain("missing_reps");
  });
  it("Max / Failure", () => {
    const m = one("125 x Max");
    expect(m.segments[0]).toMatchObject({ weight: 125, reps: null, isFailure: true });
    expect(m.setType).toBe("failure");
    const f = one("60 x Failure (13)");
    expect(f.segments[0]).toMatchObject({ weight: 60, reps: 13, isFailure: true });
  });
  it('"z" typo for "x" is corrected but flagged', () => {
    const s = one("14 z 10");
    expect(s.segments[0]).toMatchObject({ weight: 14, reps: 10 });
    expect(s.issues.map((i) => i.code)).toContain("typo_z_for_x");
  });
});

describe("parseSetLine — annotations", () => {
  it("keeps tags and raw annotations", () => {
    const s = one("205 x 4 (Spotter)");
    expect(s.tags).toContain("spotter");
    expect(s.annotations).toEqual(["Spotter"]);
  });
  it("flags pain mentions", () => {
    expect(one("70 x 4 (Hurt)").tags).toContain("pain_mention");
    expect(one("200 x 4 / 175 x 6 (Pain)").tags).toContain("pain_mention");
  });
  it("keeps unrecognised annotation text verbatim", () => {
    const s = one("75 x 10 (25s on small bar)");
    expect(s.notes).toContain("25s on small bar");
  });
  it("grip letters", () => {
    expect(one("45 x 10 N").segments[0]!.grip).toBe("normal");
    expect(one("45 x 10 H").segments[0]!.grip).toBe("hammer");
    expect(one("45 x 10 Hammer").segments[0]!.grip).toBe("hammer");
  });
  it("H/N alternating grips are not treated as a chain", () => {
    const s = one("20 x 20 H/N");
    expect(s.segments).toHaveLength(1);
  });
});

describe("parseSetLine — shorthand expansion & unparseable lines", () => {
  it('"10 x (5 sets)" expands to five bodyweight-rep sets, flagged and raw preserved', () => {
    const r = parseSetLine("10 x (5 sets)", 7);
    expect(r.status).toBe("parsed");
    if (r.status !== "parsed") return;
    expect(r.sets).toHaveLength(5);
    expect(r.sets.every((s) => s.expandedFrom === "10 x (5 sets)")).toBe(true);
    expect(r.sets[0]!.segments[0]).toMatchObject({ reps: 10 });
  });
  it('"10 x 5 (50 Total)" expands only when the arithmetic agrees', () => {
    const ok = parseSetLine("10 x 5 (50 Total)", 1);
    expect(ok.status === "parsed" && ok.sets.length).toBe(5);
  });
  it("reads each-side totals as per-side bodyweight reps", () => {
    const s = one("25 x 2 (50 total, 25 each side)");
    expect(s.segments.map((g) => [g.side, g.reps, g.weightKind])).toEqual([
      ["left", 25, "bodyweight"],
      ["right", 25, "bodyweight"],
    ]);
    expect(s.issues.map((i) => i.code)).toContain("each_side_reps");
  });
  it('parses "60 - 40 (4 each)" as a drop set', () => {
    const r = parseSetLine("60 - 40 (4 each)", 1);
    expect(r.status).toBe("parsed");
    if (r.status === "parsed") {
      expect(r.sets[0]!.segments.map((g) => [g.kind, g.weight, g.reps])).toEqual([
        ["main", 60, 4],
        ["drop", 40, 4],
      ]);
    }
  });

  it('"6 + 25 x 10" is 6×45 lb plates + 25 lb for 10 reps', () => {
    const s = one("6 + 25 x 10");
    expect(s.segments[0]).toMatchObject({ weight: 295, reps: 10, weightKind: "external" });
    expect(s.issues.map((i) => i.code)).toContain("plate_stack_45");
  });
  it("non-set text is not_set_like", () => {
    expect(parseSetLine("Bench Press", 1).status).toBe("not_set_like");
  });
  it("timed sets", () => {
    expect(one("60 x 3:40").segments[0]).toMatchObject({ weight: 60, durationSeconds: 220, reps: null });
    expect(one("45 Sec x 100").segments[0]).toMatchObject({ weight: 100, durationSeconds: 45 });
    expect(one("50lbs / 2:54").segments[0]).toMatchObject({ weight: 50, durationSeconds: 174 });
  });
});
