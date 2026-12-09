import { describe, expect, it } from "vitest";
import {
  classifyPplDay,
  formatSessionTitle,
  inferMusclesFromExercises,
  resolveSessionTitleStyle,
} from "../../src/lib/sessions/naming";

describe("session naming", () => {
  it("maps chest+triceps to Push and biceps+back muscles to Pull", () => {
    expect(classifyPplDay(["chest", "triceps"])).toBe("Push");
    expect(classifyPplDay(["biceps", "upper_back", "lats"])).toBe("Pull");
    expect(classifyPplDay(["quads", "hamstrings"])).toBe("Legs");
  });

  it("formats muscle_list like the seed user titles", () => {
    expect(formatSessionTitle(["chest", "triceps"], "muscle_list")).toBe("Chest, Triceps");
    expect(formatSessionTitle(["biceps", "upper_back", "lats"], "muscle_list")).toBe("Biceps, Back");
  });

  it("formats ppl labels for other profiles", () => {
    expect(formatSessionTitle(["chest", "triceps"], "ppl")).toBe("Push");
    expect(formatSessionTitle(["biceps", "lats"], "ppl")).toBe("Pull");
  });

  it("infers muscles from exercise primaries when title is missing", () => {
    const muscles = inferMusclesFromExercises(["chest", "chest", "triceps", "abs"]);
    expect(formatSessionTitle(muscles, "ppl")).toBe("Push");
    expect(formatSessionTitle(muscles, "muscle_list")).toContain("Chest");
  });

  it("defaults seed user to muscle_list and others to ppl", () => {
    expect(resolveSessionTitleStyle({}, { isSeedUser: true })).toBe("muscle_list");
    expect(resolveSessionTitleStyle({}, { isSeedUser: false })).toBe("ppl");
    expect(resolveSessionTitleStyle({ sessionTitleStyle: "ppl" }, { isSeedUser: true })).toBe("ppl");
  });
});
