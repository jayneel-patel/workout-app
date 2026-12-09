import { describe, expect, it } from "vitest";
import { decomposeExerciseName } from "../../src/lib/exercises/decompose";

describe("create-workout catalog targets", () => {
  it("maps leftover spellings into real movements", () => {
    expect(decomposeExerciseName("Tricep Rope").baseName).toBe("Tricep Pushdown");
    expect(decomposeExerciseName("Overhead Tricep").baseName).toBe("Overhead Tricep Extension");
    expect(decomposeExerciseName("21 7 EZ").baseName).toBe("Curl");
    expect(decomposeExerciseName("Lat Pulldoen").baseName).toBe("Lat Pulldown");
    expect(decomposeExerciseName("Calf Standing").baseName).toBe("Calf Raise");
    expect(decomposeExerciseName("Abs Decline").baseName).toBe("Ab Crunch");
    expect(decomposeExerciseName("1 Hour Treadmill").baseName).toBe("Treadmill");
    expect(decomposeExerciseName("Low To High").baseName).toBe("Chest Fly");
    expect(decomposeExerciseName("(cardio — unnamed)").baseName).toBe("Cardio");
    expect(decomposeExerciseName("Incline Chest Machine").baseName).toBe("Bench Press");
    expect(decomposeExerciseName("Incline Dumbbel").baseName).toBe("Bench Press");
    expect(decomposeExerciseName("Seated 15 x 15").baseName).toBe("Curl");
    expect(decomposeExerciseName("Single Leg Extensions").baseName).toBe("Leg Extension");
    expect(decomposeExerciseName("Forearm Rope Pull").baseName).toBe("Forearm Curl");
  });

  it("defaults common raises to dumbbell implement", () => {
    expect(decomposeExerciseName("Lateral Raise").implement).toBe("dumbbell");
    expect(decomposeExerciseName("Front Raise").implement).toBe("dumbbell");
    expect(decomposeExerciseName("Rear Delt Fly").implement).toBe("dumbbell");
  });
});
