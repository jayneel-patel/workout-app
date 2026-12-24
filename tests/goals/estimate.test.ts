import { describe, expect, it } from "vitest";
import { estimateLiftGoalDate } from "../../src/lib/goals/estimate";

describe("lift goal date", () => {
  it("aims later when recent sets are climbing", () => {
    const estimate = estimateLiftGoalDate({
      today: "2026-12-01",
      current: 225,
      target: 275,
      points: [
        { date: "2026-10-01", value: 205 },
        { date: "2026-12-01", value: 225 },
      ],
      foodPhase: "gain",
      increment: 5,
    });
    expect(estimate.date).toBeTruthy();
    expect(estimate.date! > "2026-12-01").toBe(true);
  });

  it("waits when there is no logged set for the setup", () => {
    expect(
      estimateLiftGoalDate({
        today: "2026-12-01",
        current: null,
        target: 275,
        points: [],
        foodPhase: "maintain",
        increment: null,
      }).date,
    ).toBeNull();
  });
});
