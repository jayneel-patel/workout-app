import { describe, expect, it } from "vitest";
import { decomposeExerciseName } from "../../src/lib/exercises/decompose";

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
    expect(a.variantLabel).toContain("Incline");
    expect(a.variantLabel).toContain("Dumbbell");
  });

  it("keeps smith / incline as attributes on press", () => {
    const a = decomposeExerciseName("Incline Smith Press");
    expect(a.baseName).toBe("Bench Press");
    expect(a.implement).toBe("smith");
    expect(a.angle).toBe("incline");
  });

  it("maps bare short/long pulldown sizes to MAG + cable", () => {
    const a = decomposeExerciseName("Short Lat Pulldown");
    expect(a.baseName).toBe("Lat Pulldown");
    expect(a.attachment).toBe("MAG Short");
    expect(a.implement).toBe("cable");
  });

  it("defaults unnamed lat pulldown to cable", () => {
    const a = decomposeExerciseName("Lat Pulldown");
    expect(a.implement).toBe("cable");
    expect(a.variantLabel).toBe("Cable");
  });

  it("keeps curl techniques as separate exercises", () => {
    expect(decomposeExerciseName("Incline Dumbbell Curl").baseName).toBe("Curl");
    expect(decomposeExerciseName("Dumbbell Curl").baseName).toBe("Curl");
    expect(decomposeExerciseName("Cable Hammer Curl").baseName).toBe("Hammer Curl");
    expect(decomposeExerciseName("Hammer Curl").baseName).toBe("Hammer Curl");
    expect(decomposeExerciseName("EZ Preacher Curl").baseName).toBe("Preacher Curl");
    expect(decomposeExerciseName("Incline EZ Preacher Curl").baseName).toBe("Preacher Curl");
    expect(decomposeExerciseName("Bayesian Cable Curl").baseName).toBe("Bayesian Curl");
    expect(decomposeExerciseName("Concentration Curl").baseName).toBe("Concentration Curl");
    expect(decomposeExerciseName("Spider Curl").baseName).toBe("Spider Curl");
    expect(decomposeExerciseName("Seated Leg Curl").baseName).toBe("Leg Curl");
  });

  it("uses equipment-only variants on technique curls", () => {
    const hammer = decomposeExerciseName("Cable Hammer Curl");
    expect(hammer.variantLabel).toBe("Cable");
    expect(hammer.implement).toBe("cable");

    const preacher = decomposeExerciseName("EZ Preacher Curl");
    expect(preacher.variantLabel).toBe("EZ Bar");
    expect(preacher.implement).toBe("ez_bar");

    const inclineDb = decomposeExerciseName("Incline Dumbbell Curl");
    expect(inclineDb.variantLabel).toBe("Incline · Dumbbell");
  });
});
