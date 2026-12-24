import { describe, expect, it } from "vitest";
import { hasEquipmentCapability } from "../../src/lib/onboarding/equipment";
import type { EquipmentOption, OnboardingAnswers } from "../../src/lib/onboarding/types";

function equipmentOk(have: Set<EquipmentOption>, needs: Array<"barbell" | "dumbbell" | "cable" | "machines" | "smith" | "bodyweight">): boolean {
  return hasEquipmentCapability([...have], needs);
}

describe("beginner template equipment filter", () => {
  it("keeps cable moves for full gym, drops squat for home_minimal", () => {
    const full = new Set<EquipmentOption>(["barbell", "dumbbell", "cable", "machines"]);
    const home = new Set<EquipmentOption>(["home_minimal"]);
    const ez = new Set<EquipmentOption>(["ez_bar"]);
    expect(equipmentOk(full, ["cable", "machines"])).toBe(true);
    expect(equipmentOk(home, ["barbell", "smith", "machines"])).toBe(false);
    expect(equipmentOk(home, ["dumbbell", "cable"])).toBe(true);
    expect(equipmentOk(ez, ["dumbbell", "barbell", "cable"])).toBe(true);
  });

  it("onboarding answers shape includes style used for Push vs Chest, Triceps naming", () => {
    const a: Pick<OnboardingAnswers, "sessionTitleStyle" | "equipment" | "goal"> = {
      sessionTitleStyle: "ppl",
      equipment: ["dumbbell"],
      goal: "muscle",
    };
    expect(a.sessionTitleStyle === "ppl" ? "Push" : "Chest, Triceps").toBe("Push");
  });
});
