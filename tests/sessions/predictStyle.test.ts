import { describe, expect, it } from "vitest";
import { predictTrainingStyle } from "../../src/lib/sessions/predictStyle";

describe("predictTrainingStyle", () => {
  it("prefers the weekday habit when it dominates", () => {
    // 2026-12-10 is Thursday
    const history = [
      { title: "Shoulders, Back", performedOn: "2026-11-05" }, // Thu
      { title: "Shoulders, Back", performedOn: "2026-11-12" },
      { title: "Shoulders, Back", performedOn: "2026-11-19" },
      { title: "Shoulders, Back", performedOn: "2026-11-26" },
      { title: "Shoulders, Back", performedOn: "2026-12-03" },
      { title: "Chest, Arms", performedOn: "2026-12-09" }, // Wed
    ];
    const pred = predictTrainingStyle(history, "2026-12-10");
    expect(pred?.key).toBe("back, shoulders");
    expect(pred!.score).toBeGreaterThan(1);
    expect(pred!.reasons.some((r) => /weekday/i.test(r))).toBe(true);
  });

  it("uses sequence when the last session strongly predicts the next", () => {
    const history = [
      { title: "Legs", performedOn: "2026-11-01" },
      { title: "Chest, Arms", performedOn: "2026-11-02" },
      { title: "Legs", performedOn: "2026-11-08" },
      { title: "Chest, Arms", performedOn: "2026-11-09" },
      { title: "Legs", performedOn: "2026-11-15" },
      { title: "Chest, Arms", performedOn: "2026-11-16" },
      { title: "Legs", performedOn: "2026-12-09" },
    ];
    const pred = predictTrainingStyle(history, "2026-12-10");
    expect(pred?.displayTitle).toMatch(/Chest/i);
    expect(pred!.reasons.some((r) => /follows/i.test(r))).toBe(true);
  });

  it("penalizes repeating yesterday’s focus", () => {
    // Thursdays are usually Chest, but yesterday was already Chest — prefer elsewhere.
    const history = [
      { title: "Chest, Arms", performedOn: "2026-11-05" }, // Thu
      { title: "Back, Shoulders", performedOn: "2026-11-06" },
      { title: "Chest, Arms", performedOn: "2026-11-12" }, // Thu
      { title: "Back, Shoulders", performedOn: "2026-11-13" },
      { title: "Chest, Arms", performedOn: "2026-11-19" }, // Thu
      { title: "Back, Shoulders", performedOn: "2026-11-20" },
      { title: "Chest, Arms", performedOn: "2026-12-09" }, // Wed (yesterday vs Thu Dec 10)
    ];
    const pred = predictTrainingStyle(history, "2026-12-10");
    expect(pred?.key).not.toBe("arms, chest");
  });

  it("keeps an established weekday habit over sequence noise", () => {
    // Wednesdays are usually Cardio; last session was Shoulders/Back which often
    // transitions to Chest — habit should still win once the weekday pattern is clear.
    const history: { title: string; performedOn: string }[] = [];
    for (let i = 0; i < 6; i++) {
      // Wednesdays: 2026-10-14, 10-21, 10-28, 11-04, 11-11, 11-18
      const wed = new Date(Date.UTC(2026, 9, 14 + i * 7));
      history.push({ title: "Cardio", performedOn: wed.toISOString().slice(0, 10) });
      history.push({
        title: "Shoulders, Back",
        performedOn: new Date(wed.getTime() + 86_400_000).toISOString().slice(0, 10), // Thu
      });
      history.push({
        title: "Chest, Triceps",
        performedOn: new Date(wed.getTime() + 2 * 86_400_000).toISOString().slice(0, 10), // Fri
      });
    }
    // Most recent before next Wed: Shoulders, Back (sequence bait toward Chest)
    history.push({ title: "Shoulders, Back", performedOn: "2026-12-10" }); // Thu
    const pred = predictTrainingStyle(history, "2026-12-16"); // Wed
    expect(pred?.key).toBe("cardio");
    expect(pred!.reasons.some((r) => /weekday/i.test(r))).toBe(true);
  });
});
