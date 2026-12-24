import { describe, expect, it } from "vitest";
import { parseMyFitnessPalCsv } from "../../src/lib/nutrition/mfp";
import { parseAppleHealthXml } from "../../src/lib/nutrition/appleHealth";
import {
  advancePhase,
  inferredProteinG,
  phaseCalorieTarget,
  predictGoalDate,
  startingPhase,
  weeklyWeightChange,
} from "../../src/lib/nutrition/plan";
import { foodGoalFromTraining, projectGoalOutlook } from "../../src/lib/nutrition/outlook";
import { nutritionDraftFromOnboarding, parseNutritionProfile, readNutritionProfile } from "../../src/lib/nutrition/setup";
import {
  activityFromWeeklyDays,
  estimateTdeeFromWeeklyDays,
  calorieTarget,
  estimateBmr,
  estimateTdee,
  estimateTdeeFromLog,
  goalFromTrainingGoal,
  proteinGuideG,
} from "../../src/lib/nutrition/tdee";

const sampleProfile = {
  sex: "female" as const,
  ageYears: 30,
  heightCm: 165,
  weight: 150,
  weightUnit: "lb" as const,
  goal: "cut_then_build" as const,
  intensity: "steady" as const,
  cutWeight: 140,
  bulkWeight: 155,
};

describe("tdee estimates", () => {
  it("uses Mifflin-St Jeor and leaves the target blank when inputs are missing", () => {
    expect(estimateBmr({ sex: "male", ageYears: 24, heightCm: 178, weightKg: 81.6 })).toBe(1814);
    expect(estimateBmr({ sex: null, ageYears: 24, heightCm: 178, weightKg: 81.6 })).toBeNull();
    expect(estimateTdee(1814, "moderate")).toBe(2812);
    expect(calorieTarget(2812, "cut")).toBe(2412);
  });

  it("waits for enough logged days before estimating from intake", () => {
    const short = Array.from({ length: 5 }, () => ({ calories: 2500, weightKg: 82 }));
    expect(estimateTdeeFromLog(short)).toBeNull();
    const long = Array.from({ length: 10 }, (_, index) => ({ calories: 2500, weightKg: 82 - index * 0.05 }));
    expect(estimateTdeeFromLog(long)).toBeGreaterThan(2500);
  });

  it("carries the last weight forward when later days have calories only", () => {
    const days = Array.from({ length: 10 }, (_, index) => ({
      calories: 2500,
      weightKg: index === 0 ? 82 : index === 9 ? 81.5 : null,
    }));
    expect(estimateTdeeFromLog(days)).toBeGreaterThan(2500);
  });

  it("reads activity, goal, and protein from training and body weight", () => {
    expect(activityFromWeeklyDays(5)).toBe("active");
    expect(estimateTdeeFromWeeklyDays(1800, 3)).toBeLessThan(estimateTdeeFromWeeklyDays(1800, 4)!);
    expect(estimateTdeeFromWeeklyDays(1800, 4)).toBeLessThan(estimateTdeeFromWeeklyDays(1800, 5)!);
    expect(estimateTdeeFromWeeklyDays(1800, 5)).toBeLessThan(estimateTdeeFromWeeklyDays(1800, 6)!);
    expect(goalFromTrainingGoal("hypertrophy")).toBe("gain");
    expect(proteinGuideG(180, "lb")).toBe(144);
  });
});

describe("food plan", () => {
  it("keeps a cut-then-build goal in the cut phase until the cut weight", () => {
    const profile = parseNutritionProfile(sampleProfile);
    expect(startingPhase(profile, 150)).toBe("cut");
    expect(profile.phase).toBe("cut");
    const afterCut = { ...profile, phase: advancePhase(profile, 140) };
    expect(afterCut.phase).toBe("gain");
    expect(advancePhase(afterCut, 155)).toBe("maintain");
    expect(advancePhase(afterCut, 148)).toBe("gain");
    expect(phaseCalorieTarget(2600, "cut", "weight_loss", "steady", 1600)).toBe(2100);
    expect(phaseCalorieTarget(2600, "cut", "weight_loss", "easy", 1600)).toBe(2350);
    expect(phaseCalorieTarget(2600, "cut", "fat_loss", "steady", 1600)).toBe(2250);
    expect(inferredProteinG(150, "lb", "fat_loss", "cut")).toBe(150);
  });

  it("sets up from body stats and a goal without asking for calories or training days", () => {
    const profile = parseNutritionProfile(sampleProfile);
    expect(profile.goal).toBe("cut_then_build");
    expect(profile.overrides.calorieTarget).toBeNull();
    expect(() => parseNutritionProfile({ ...sampleProfile, goal: "weight_loss", intensity: undefined, cutWeight: 140 })).toThrow(
      /quickly/,
    );
  });

  it("ignores old workout-profile placeholders until food setup is saved", () => {
    expect(readNutritionProfile({ onboarding: { age: 24, heightCm: 178 } })).toBeNull();
  });

  it("predicts a date from weigh-ins and waits when the trend is flat", () => {
    const weekly = weeklyWeightChange([
      { date: "2026-12-01", weight: 152 },
      { date: "2026-12-15", weight: 150 },
    ]);
    expect(weekly).toBeCloseTo(-1, 5);
    const prediction = predictGoalDate({
      today: "2026-12-15",
      currentWeight: 150,
      targetWeight: 140,
      weeklyChange: weekly,
      phase: "cut",
      paceSource: "weigh_ins",
    });
    expect(prediction.date).toBe("2027-02-23");
    expect(
      predictGoalDate({
        today: "2026-12-15",
        currentWeight: 150,
        targetWeight: 140,
        weeklyChange: 0,
        phase: "cut",
        paceSource: "weigh_ins",
      }).date,
    ).toBeNull();
  });

  it("projects a lower future weight and expenditure on a cut", () => {
    const cut = projectGoalOutlook({
      sex: "female",
      ageYears: 30,
      heightCm: 165,
      weight: 150,
      weightUnit: "lb",
      goal: "fat_loss",
      daysPerWeek: 4,
    });
    const bulk = projectGoalOutlook({
      sex: "female",
      ageYears: 30,
      heightCm: 165,
      weight: 150,
      weightUnit: "lb",
      goal: "muscle",
      daysPerWeek: 4,
    });
    expect(cut).not.toBeNull();
    expect(bulk).not.toBeNull();
    expect(cut!.calorieTarget).toBeLessThan(cut!.tdee);
    expect(bulk!.calorieTarget).toBeGreaterThan(bulk!.tdee);
    expect(cut!.futureWeight).toBeLessThan(150);
    expect(cut!.futureTdee).toBeLessThan(cut!.tdee);
    expect(bulk!.futureWeight).toBeGreaterThan(150);
    expect(bulk!.futureTdee).toBeGreaterThan(bulk!.tdee);
  });

  it("builds the food plan from onboarding answers", () => {
    expect(foodGoalFromTraining("fat_loss")).toBe("fat_loss");
    expect(foodGoalFromTraining("hypertrophy")).toBe("muscle");
    expect(foodGoalFromTraining("general")).toBe("health");
    expect(foodGoalFromTraining("cut_then_build")).toBe("cut_then_build");
    const draft = nutritionDraftFromOnboarding({
      sex: "unspecified",
      ageYears: 28,
      heightCm: 170,
      bodyWeight: 160,
      bodyWeightUnit: "lb",
      goal: "fat_loss",
    });
    expect(draft?.goal).toBe("fat_loss");
    expect(parseNutritionProfile(draft).sex).toBe("unspecified");
  });
});

describe("MyFitnessPal CSV", () => {
  it("sums meal rows on the same date and keeps blank macros empty", () => {
    const days = parseMyFitnessPalCsv(
      ["Date,Meal,Calories,Fat (g),Carbohydrates (g),Protein (g)", "2026-12-22,Lunch,600,20,50,40", "2026-12-22,Dinner,700,,,55"].join(
        "\n",
      ),
    );
    expect(days).toEqual([{ date: "2026-12-22", calories: 1300, proteinG: 95, carbsG: 50, fatG: 20 }]);
  });
});

describe("Apple Health export", () => {
  it("rolls weight, calories, steps, and sleep up to the day", () => {
    const xml = `
      <Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" value="180" startDate="2026-12-22 07:00:00 -0500" endDate="2026-12-22 07:00:00 -0500"/>
      <Record type="HKQuantityTypeIdentifierDietaryEnergyConsumed" unit="kcal" value="600" startDate="2026-12-22 12:00:00 -0500" endDate="2026-12-22 12:00:00 -0500"/>
      <Record type="HKQuantityTypeIdentifierDietaryEnergyConsumed" unit="kcal" value="700" startDate="2026-12-22 18:00:00 -0500" endDate="2026-12-22 18:00:00 -0500"/>
      <Record type="HKQuantityTypeIdentifierStepCount" unit="count" value="1200" startDate="2026-12-22 08:00:00 -0500" endDate="2026-12-22 09:00:00 -0500"/>
      <Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="2026-12-21 23:00:00 -0500" endDate="2026-12-22 06:30:00 -0500"/>
    `;
    expect(parseAppleHealthXml(xml)).toEqual([
      {
        date: "2026-12-21",
        morningWeight: null,
        weightUnit: null,
        calories: null,
        steps: null,
        sleepMinutes: 450,
      },
      {
        date: "2026-12-22",
        morningWeight: 180,
        weightUnit: "lb",
        calories: 1300,
        steps: 1200,
        sleepMinutes: null,
      },
    ]);
  });
});
