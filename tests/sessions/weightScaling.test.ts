import { describe, expect, it } from "vitest";
import {
  defaultDropWeight,
  scaleRepsForWeightChange,
  weightStepFor,
} from "../../src/lib/sessions/weightScaling";

describe("weightScaling", () => {
  it("picks sensible step sizes from load magnitude and history", () => {
    expect(weightStepFor(15)).toBe(1);
    expect(weightStepFor(45)).toBe(2.5);
    expect(weightStepFor(45, [45, 50, 55])).toBe(5);
    expect(weightStepFor(100)).toBe(5);
    expect(weightStepFor(210)).toBe(10);
    expect(weightStepFor(210, [205, 210, 215, 220])).toBe(5);
    expect(weightStepFor(215)).toBe(5);
  });

  it("scales reps inversely as weight increases or decreases", () => {
    // 45 x 10 -> increasing weight decreases suggested reps
    const heavier = scaleRepsForWeightChange({
      anchorWeight: 45,
      anchorReps: 10,
      nextWeight: 55,
    });
    expect(heavier).not.toBeNull();
    expect(heavier!).toBeLessThan(10);

    // 45 x 10 -> decreasing weight increases suggested reps
    const lighter = scaleRepsForWeightChange({
      anchorWeight: 45,
      anchorReps: 10,
      nextWeight: 35,
    });
    expect(lighter).not.toBeNull();
    expect(lighter!).toBeGreaterThan(10);

    // Unchanged weight keeps anchor reps
    expect(
      scaleRepsForWeightChange({ anchorWeight: 45, anchorReps: 10, nextWeight: 45 }),
    ).toBe(10);
  });

  it("computes a clean snapped default dropset weight", () => {
    expect(defaultDropWeight(210, [200, 210, 220])).toBe(160);
    expect(defaultDropWeight(15)).toBe(12);
    expect(defaultDropWeight(null)).toBeNull();
  });
});
