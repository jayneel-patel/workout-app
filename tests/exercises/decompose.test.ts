import { describe, expect, it } from "vitest";
import { decomposeExerciseName } from "../../src/lib/exercises/decompose";
import { muscleGroupFromExerciseName } from "../../src/lib/catalog/muscleGroups";

describe("decomposeExerciseName", () => {
  it("groups lat pulldown spellings under one base", () => {
    const a = decomposeExerciseName("MAG Wide Lat Pulldown");
    const b = decomposeExerciseName("Lat Pulldown Machine");
    const c = decomposeExerciseName("Plate Machine Lat Pulldown");
    expect(a.baseName).toBe("Lat Pulldown");
    expect(b.baseName).toBe("Lat Pulldown");
    expect(c.baseName).toBe("Lat Pulldown");
    expect(a.attachment).toMatch(/MAG Wide/);
    expect(b.implement).toBe("machine");
    expect(c.implement).toBe("plate_loaded");
  });

  it("splits incline dumbbell bench from flat barbell", () => {
    const a = decomposeExerciseName("Incline Dumbbell Bench");
    const b = decomposeExerciseName("Bench Press");
    expect(a.baseName).toBe("Bench Press");
    expect(b.baseName).toBe("Bench Press");
    expect(a.angle).toBe("incline");
    expect(a.implement).toBe("dumbbell");
    expect(b.implement).toBe("barbell");
  });

  it("keeps smith / incline as attributes on press", () => {
    const a = decomposeExerciseName("Incline Smith Press");
    expect(a.baseName).toBe("Bench Press");
    expect(a.implement).toBe("smith");
    expect(a.angle).toBe("incline");
  });

  it("folds curl techniques into Curl variants; leg curl stays separate", () => {
    expect(decomposeExerciseName("Incline Dumbbell Curl").baseName).toBe("Curl");
    expect(decomposeExerciseName("Cable Hammer Curl").baseName).toBe("Curl");
    expect(decomposeExerciseName("Cable Hammer Curl").grip).toBe("hammer");
    expect(decomposeExerciseName("EZ Preacher Curl").baseName).toBe("Curl");
    expect(decomposeExerciseName("EZ Preacher Curl").attachment).toBe("Preacher");
    expect(decomposeExerciseName("Bayesian Cable Curl").baseName).toBe("Curl");
    expect(decomposeExerciseName("Bayesian Cable Curl").attachment).toBe("Bayesian");
    expect(decomposeExerciseName("Spider Curl").attachment).toBe("Spider");
    expect(decomposeExerciseName("Seated Leg Curl").baseName).toBe("Leg Curl");
  });

  it("folds upright row into Row", () => {
    const a = decomposeExerciseName("Upright Row");
    expect(a.baseName).toBe("Row");
    expect(a.attachment).toBe("Upright");
  });

  it("uses equipment labels on curl variants", () => {
    expect(decomposeExerciseName("Cable Hammer Curl").variantLabel).toContain("Cable");
    expect(decomposeExerciseName("Cable Hammer Curl").variantLabel).toContain("Hammer");
    expect(decomposeExerciseName("EZ Preacher Curl").variantLabel).toContain("EZ Bar");
  });
});

describe("muscleGroupFromExerciseName", () => {
  it("classifies leg curl as hamstrings not biceps", () => {
    expect(muscleGroupFromExerciseName("Leg Curl")).toBe("hamstrings");
    expect(muscleGroupFromExerciseName("Seated Leg Curl")).toBe("hamstrings");
    expect(muscleGroupFromExerciseName("Curl")).toBe("biceps");
    expect(muscleGroupFromExerciseName("Hammer Curl")).toBe("biceps");
  });

  it("classifies specialty presses and hangs", () => {
    expect(muscleGroupFromExerciseName("Arnold Press")).toBe("front_delts");
    expect(muscleGroupFromExerciseName("Squeeze Press")).toBe("chest");
    expect(muscleGroupFromExerciseName("Deadhang")).toBe("lats");
    expect(muscleGroupFromExerciseName("JM Press")).toBe("triceps");
  });
});
