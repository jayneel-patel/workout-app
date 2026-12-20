import { describe, expect, it } from "vitest";
import { prepareSingleWorkoutNotes } from "../../src/lib/import/singleWorkoutNotes";

describe("prepareSingleWorkoutNotes", () => {
  it("uses the chosen day when the paste has no date", () => {
    const prepared = prepareSingleWorkoutNotes(
      "Chest\nBench Press\n135 x 8\n135 x 6",
      "2026-12-18",
    );
    expect(prepared.session.isoDate).toBe("2026-12-18");
    expect(prepared.session.titleRaw).toBe("Chest");
    expect(prepared.session.exercises[0]?.sets).toHaveLength(2);
  });

  it("fills a missing year from the chosen day", () => {
    const prepared = prepareSingleWorkoutNotes(
      "December 18\nThursday\nShoulders, Back\nLateral Raise\n40 x 10",
      "2026-12-18",
    );
    expect(prepared.session.isoDate).toBe("2026-12-18");
    expect(prepared.session.exercises).toHaveLength(1);
  });

  it("rejects more than one workout in the paste", () => {
    expect(() =>
      prepareSingleWorkoutNotes(
        "December 18 2026\nChest\nBench Press\n135 x 8\n\nDecember 19 2026\nBack\nRow\n135 x 10",
        "2026-12-18",
      ),
    ).toThrow(/one workout/i);
  });
});
