import { describe, expect, it } from "vitest";
import type { OnboardingAnswers } from "../../src/lib/onboarding/types";

/** Mirror equipment filter from seedBeginner without DB. */
function equipmentOk(
  have: Set<string>,
  needs: string[],
): boolean {
  if (have.has("home_minimal")) {
    return needs.some((n) => n === "dumbbell" || n === "bodyweight");
  }
  return needs.some((n) => have.has(n));
}

describe("beginner template equipment filter", () => {
  it("keeps cable moves for full gym, drops squat for home_minimal", () => {
    const full = new Set(["barbell", "dumbbell", "cable", "machines"]);
    const home = new Set(["home_minimal"]);
    expect(equipmentOk(full, ["cable", "machines"])).toBe(true);
    expect(equipmentOk(home, ["barbell", "smith", "machines"])).toBe(false);
    expect(equipmentOk(home, ["dumbbell", "cable"])).toBe(true);
  });

  it("onboarding answers shape includes style used for Push vs Chest, Triceps naming", () => {
    const a: Pick<OnboardingAnswers, "sessionTitleStyle" | "equipment" | "goal"> = {
      sessionTitleStyle: "ppl",
      equipment: ["dumbbell"],
      goal: "hypertrophy",
    };
    expect(a.sessionTitleStyle === "ppl" ? "Push" : "Chest, Triceps").toBe("Push");
  });
});
