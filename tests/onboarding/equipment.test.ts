import { describe, expect, it } from "vitest";
import {
  TRAINING_CATEGORIES,
  equipmentCapabilities,
  hasEquipmentCapability,
} from "../../src/lib/onboarding/equipment";

describe("onboarding equipment", () => {
  it("uses plain labels a new person can recognize", () => {
    const labels = TRAINING_CATEGORIES.flatMap((category) => [
      category.label,
      ...category.options.map((option) => option.label),
    ]);
    expect(labels).toContain("Workout machines");
    expect(labels).toContain("Exercise bike");
    expect(labels).not.toContain("Weight-stack machines");
    expect(labels).not.toContain("EZ bar");
  });

  it("maps specific machines and free weights onto starter capabilities", () => {
    expect([...equipmentCapabilities(["kettlebell", "ez_bar", "leg_press"])].sort()).toEqual([
      "barbell",
      "dumbbell",
      "machines",
    ]);
    expect(hasEquipmentCapability(["pullup_bar"], ["bodyweight"])).toBe(true);
    expect(hasEquipmentCapability(["treadmill"], ["barbell", "dumbbell"])).toBe(false);
  });
});
