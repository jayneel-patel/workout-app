import { describe, expect, it } from "vitest";
import { exerciseSlug } from "../../src/lib/exercises/slugs";
import { parseWorkoutParam, workoutPath } from "../../src/lib/workouts/paths";

describe("workoutPath", () => {
  it("uses ISO date and ordinal suffix", () => {
    expect(workoutPath("2026-12-07")).toBe("/workouts/2026-12-07");
    expect(workoutPath("2026-12-07", 2)).toBe("/workouts/2026-12-07-2");
  });
});

describe("parseWorkoutParam", () => {
  it("parses dates, ordinals, and uuids", () => {
    expect(parseWorkoutParam("2026-12-07")).toEqual({
      kind: "date",
      performedOn: "2026-12-07",
      sessionOrdinal: 1,
    });
    expect(parseWorkoutParam("2026-12-07-2")).toEqual({
      kind: "date",
      performedOn: "2026-12-07",
      sessionOrdinal: 2,
    });
    expect(parseWorkoutParam("00000000-0000-4000-8000-000000000001").kind).toBe("uuid");
  });
});

describe("exerciseSlug", () => {
  it("slugifies names", () => {
    expect(exerciseSlug("Bench Press")).toBe("bench-press");
    expect(exerciseSlug("Lat Pulldown (MAG Short)")).toBe("lat-pulldown-mag-short");
  });
});
