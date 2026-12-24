import { describe, expect, it } from "vitest";
import {
  estimateStartingLoads,
  familyForExerciseName,
  lookupStartingLoad,
} from "../../src/lib/onboarding/estimateStarts";
import type { OnboardingAnswers } from "../../src/lib/onboarding/types";

const base: OnboardingAnswers = {
  experience: "beginner",
  sex: "male",
  bodyWeight: 180,
  bodyWeightUnit: "lb",
  equipment: ["barbell", "dumbbell", "cable", "machines"],
  goal: "muscle",
  daysPerWeek: 4,
  sessionTitleStyle: "ppl",
};

describe("onboarding starting loads", () => {
  it("returns conservative loads scaled by experience", () => {
    const beginner = estimateStartingLoads(base);
    const intermediate = estimateStartingLoads({ ...base, experience: "intermediate" });
    const benchB = beginner.find((l) => l.family === "bench_press")!;
    const benchI = intermediate.find((l) => l.family === "bench_press")!;
    expect(benchB.weight).toBeLessThan(benchI.weight);
    expect(benchB.reps).toBe(10);
  });

  it("filters families by available equipment", () => {
    const home = estimateStartingLoads({
      ...base,
      equipment: ["home_minimal"],
    });
    expect(home.some((l) => l.family === "curl")).toBe(true);
    expect(home.some((l) => l.family === "squat")).toBe(false);

    const machines = estimateStartingLoads({
      ...base,
      equipment: ["plate_loaded", "leg_press"],
    });
    expect(machines.some((l) => l.family === "squat")).toBe(true);
    expect(machines.some((l) => l.family === "curl")).toBe(false);

    const cardio = estimateStartingLoads({
      ...base,
      equipment: ["treadmill", "bike"],
    });
    expect(cardio).toHaveLength(0);
  });

  it("maps exercise names to families for suggestions", () => {
    expect(familyForExerciseName("Bench Press")).toBe("bench_press");
    expect(familyForExerciseName("Lat Pulldown")).toBe("pulldown");
    const loads = estimateStartingLoads(base);
    expect(lookupStartingLoad(loads, "Incline Dumbbell Curl")?.family).toBe("curl");
  });
});
