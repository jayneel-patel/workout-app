import { describe, expect, it } from "vitest";
import { parseMyFitnessPalCsv } from "../../src/lib/nutrition/mfp";
import { calorieTarget, estimateBmr, estimateTdee, estimateTdeeFromLog } from "../../src/lib/nutrition/tdee";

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
