import { describe, expect, it } from "vitest";
import { applyLighterDayToOpening, suggestNextSet } from "../../src/lib/sessions/adaptSets";

describe("adaptive next-set suggestions", () => {
  it("repeats last set when in the zone", () => {
    const next = suggestNextSet({
      openingWeight: 50,
      openingReps: 10,
      targetRepsMin: 8,
      targetRepsMax: 12,
      lighterDay: false,
      logged: [{ weight: 50, reps: 10, setNumber: 1 }],
    });
    expect(next.weight).toBe(50);
    expect(next.reps).toBe(10);
    expect(next.detectLighterDay).toBe(false);
  });

  it("bumps load after crushing the top of the target", () => {
    const next = suggestNextSet({
      openingWeight: 50,
      openingReps: 10,
      targetRepsMin: 8,
      targetRepsMax: 12,
      lighterDay: false,
      increment: 2.5,
      logged: [{ weight: 50, reps: 12, setNumber: 1 }],
    });
    expect(next.weight).toBe(52.5);
    expect(next.reps).toBe(8);
  });

  it("drops load after missing the floor", () => {
    const next = suggestNextSet({
      openingWeight: 50,
      openingReps: 10,
      targetRepsMin: 8,
      targetRepsMax: 12,
      lighterDay: false,
      logged: [{ weight: 50, reps: 5, setNumber: 1 }],
    });
    expect(next.weight!).toBeLessThan(50);
  });

  it("detects lighter day when set 1 is well under opening suggestion", () => {
    const next = suggestNextSet({
      openingWeight: 100,
      openingReps: 8,
      targetRepsMin: 6,
      targetRepsMax: 10,
      lighterDay: false,
      logged: [{ weight: 80, reps: 10, setNumber: 1 }],
    });
    expect(next.detectLighterDay).toBe(true);
  });

  it("scales opening weight for explicit lighter day", () => {
    expect(applyLighterDayToOpening(100, true, 0.85, 2.5)).toBe(85);
    expect(applyLighterDayToOpening(100, false)).toBe(100);
  });
});
