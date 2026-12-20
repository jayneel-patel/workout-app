import { describe, expect, it } from "vitest";
import { computeWeightedReps, repWeightScale } from "../../src/lib/sessions/weightedReps";

describe("weightedReps", () => {
  it("matches the 40 weighted-reps scale with ceiling rounding per set", () => {
    // Reference working weight 200:
    //   245 (1.225x -> 2.0x)  * 1  = 2
    //   215 (1.075x -> 1.5x)  * 10 = 15
    //   150 (0.75x  -> 0.75x) * 10 = ceil(7.5) = 8
    //   100 (0.50x  -> 0.5x)  * 30 = 15
    //   Total = 40 weighted reps (51 actual)
    const result = computeWeightedReps(
      [
        { weight: 245, reps: 1 },
        { weight: 215, reps: 10 },
        { weight: 150, reps: 10 },
        { weight: 100, reps: 30 },
      ],
      200,
    );
    expect(result.perSet.map((p) => p.scale)).toEqual([2, 1.5, 0.75, 0.5]);
    expect(result.perSet.map((p) => p.weightedReps)).toEqual([2, 15, 8, 15]);
    expect(result.weightedTotal).toBe(40);
    expect(result.rawTotal).toBe(51);
  });

  it("counts straight sets at normal working weight 1:1", () => {
    const result = computeWeightedReps(
      [
        { weight: 135, reps: 10 },
        { weight: 135, reps: 10 },
        { weight: 135, reps: 10 },
      ],
      135,
    );
    expect(result.weightedTotal).toBe(30);
    expect(result.rawTotal).toBe(30);
  });

  it("handles bodyweight sets and no-history auto-reference cleanly", () => {
    const bw = computeWeightedReps([{ weight: null, reps: 12 }, { weight: null, reps: 10 }], null);
    expect(bw.weightedTotal).toBe(22);

    // No prior suggestion: 100 warmup vs 200 top set -> ref = 170
    // 100/170 = 0.59 (<0.65 -> 0.5x), 200/170 = 1.18 (>=1.05 -> 1.5x)
    expect(repWeightScale(100, 170)).toBe(0.5);
    expect(repWeightScale(200, 170)).toBe(1.5);
    const auto = computeWeightedReps(
      [
        { weight: 100, reps: 10 },
        { weight: 200, reps: 10 },
      ],
      null,
    );
    expect(auto.weightedTotal).toBe(20); // 5 + 15
    expect(auto.rawTotal).toBe(20);
  });

  it("counts drop-set reps 1:1 instead of discounting the lighter burnout load", () => {
    const result = computeWeightedReps(
      [
        { weight: 210, reps: 8 },
        { weight: 160, reps: 10, isDrop: true },
        { weight: 120, reps: 12, isDrop: true },
      ],
      200,
    );
    expect(result.perSet.map((p) => p.scale)).toEqual([1.5, 1, 1]);
    expect(result.perSet.map((p) => p.weightedReps)).toEqual([12, 10, 12]);
    expect(result.weightedTotal).toBe(34);
    expect(result.rawTotal).toBe(30);
  });
});
