import { describe, expect, it } from "vitest";
import { parseNotesFile } from "@/lib/importers/notes";
import { findPre2025Outliers, isPost2025 } from "@/lib/validation/outliers";

const note = (date: string, sets: string[]) => [`${date}`, "Monday", "Chest", "", "Bench Press", ...sets, ""].join("\n");

describe("pre-2025 outlier rule", () => {
  it("cutoff is by year", () => {
    expect(isPost2025("2024-12-31")).toBe(false);
    expect(isPost2025("2025-01-01")).toBe(true);
    expect(isPost2025(null)).toBe(false);
  });

  it("does not exclude confirmed conventions like +N even when they only appear before 2025", () => {
    const text = [
      note("March 3 2024", ["100 x 8 + 2", "60 x 12 x 2"]),
      note("March 3 2025", ["100 x 8", "100 x 8 / 5", "60 x 10 x 2"]),
    ].join("\n");
    expect(findPre2025Outliers([parseNotesFile("datasheet-1.txt", text)]).excluded).toEqual([]);
  });

  it("never excludes confirmed conventions (partials, drop sets, same-weight continuation)", () => {
    const text = [note("March 3 2024", ["90 x 10 x 5p", "47.5 x 2 / 35 x 10", "67.5 x 10 / 5"]), note("March 3 2025", ["100 x 8"])].join("\n");
    const reasons = findPre2025Outliers([parseNotesFile("f.txt", text)]).excluded.flatMap((e) => e.reasons);
    expect(reasons.filter((r) => /partial|drop|continuation_inherited_weight/.test(r))).toEqual([]);
  });

  it("does not exclude old sets for annotation words alone (the numbers are still valid)", () => {
    const text = [note("March 3 2024", ["185 x 8 (no spotter)"]), note("March 3 2025", ["185 x 8"])].join("\n");
    expect(findPre2025Outliers([parseNotesFile("f.txt", text)]).excluded).toEqual([]);
  });

  it("never excludes 2025+ sets, even when they are unusual", () => {
    const text = [note("March 3 2025", ["100 x 8 + 2"])].join("\n");
    expect(findPre2025Outliers([parseNotesFile("f.txt", text)]).excluded).toEqual([]);
  });
});
