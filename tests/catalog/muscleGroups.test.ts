import { describe, expect, it } from "vitest";
import {
  muscleGroupFromExerciseName,
  muscleGroupsFromTitle,
  resolveExerciseMuscleGroup,
} from "../../src/lib/catalog/muscleGroups";

describe("muscleGroupsFromTitle", () => {
  it("parses split titles", () => {
    expect(muscleGroupsFromTitle("Chest, Triceps")).toEqual(["chest", "triceps"]);
    expect(muscleGroupsFromTitle("Biceps, Back")).toEqual(["biceps", "upper_back", "lats"]);
    expect(muscleGroupsFromTitle("Shoulders + Back")).toContain("front_delts");
  });
});

describe("muscleGroupFromExerciseName", () => {
  it("classifies common lifts", () => {
    expect(muscleGroupFromExerciseName("Incline Smith Press")).toBe("chest");
    expect(muscleGroupFromExerciseName("MAG Wide Lat Pulldown")).toBe("lats");
    expect(muscleGroupFromExerciseName("Rear Delt Fly (#2)")).toBe("rear_delts");
    expect(muscleGroupFromExerciseName("Tricep Pushdown")).toBe("triceps");
    expect(muscleGroupFromExerciseName("Standing EZ Curl")).toBe("biceps");
  });
});

describe("resolveExerciseMuscleGroup", () => {
  it("prefers name over title votes", () => {
    expect(resolveExerciseMuscleGroup("Bench Press", ["biceps", "biceps"])).toBe("chest");
  });

  it("uses title votes when name is unknown", () => {
    expect(resolveExerciseMuscleGroup("Mystery Machine", ["chest", "chest", "triceps"])).toBe("chest");
  });
});
