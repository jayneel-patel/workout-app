import { describe, expect, it } from "vitest";
import { epleyE1rm } from "../../src/lib/analytics/e1rm";
import { parseDateRange } from "../../src/lib/analytics/range";
import type { StrengthPoint } from "../../src/lib/analytics/types";
import { topMovementsBySessions } from "../../src/lib/analytics/series";
import { buildExerciseFrequency, buildWeeklyVolume, filterPointsByRange } from "../../src/lib/analytics/volume";

function pt(partial: Partial<StrengthPoint> & Pick<StrengthPoint, "setId" | "performedOn" | "weight" | "reps">): StrengthPoint {
  const weight = partial.weight;
  const reps = partial.reps;
  return {
    exerciseId: "ex1",
    exerciseName: "Bench Press",
    variantId: null,
    variantName: null,
    implement: "barbell",
    angle: "flat",
    attachment: null,
    stance: null,
    grip: null,
    weightUnit: "lb",
    weightKind: "external",
    e1rmEstimated: weight != null && reps != null ? epleyE1rm(weight, reps) : null,
    volume: weight != null && reps != null ? weight * reps : null,
    ...partial,
  };
}

describe("parseDateRange", () => {
  it("defaults to since 2025 but allows all history and pre-2025 custom from", () => {
    const r = parseDateRange({ range: "90d", to: "2026-12-07" });
    expect(r.from).toBe("2026-09-08");
    expect(r.to).toBe("2026-12-07");
    expect(r.preset).toBe("90d");

    const def = parseDateRange({ to: "2026-12-07" });
    expect(def.from).toBe("2025-01-01");
    expect(def.preset).toBe("since_2025");

    const all = parseDateRange({ range: "all", to: "2026-12-07" });
    expect(all.from).toBe("2000-01-01");
    expect(all.preset).toBe("all");

    const early = parseDateRange({ from: "2022-01-01", to: "2026-12-07" });
    expect(early.from).toBe("2022-01-01");
    expect(early.preset).toBe("custom");

    const fresh = parseDateRange({ to: "2026-12-07", floor: null });
    expect(fresh.from).toBe("2000-01-01");
    expect(fresh.preset).toBe("all");
  });
});

describe("volume helpers", () => {
  it("buckets weekly volume and filters ranges", () => {
    const points = [
      pt({ setId: "a", performedOn: "2026-01-05", weight: 100, reps: 5 }),
      pt({ setId: "b", performedOn: "2026-01-07", weight: 100, reps: 5 }),
      pt({ setId: "c", performedOn: "2026-01-14", weight: 135, reps: 5 }),
    ];
    const weeks = buildWeeklyVolume(points);
    expect(weeks.length).toBe(2);
    expect(weeks[0]!.sessionCount).toBe(2);
    expect(weeks[0]!.volume).toBe(1000);

    const filtered = filterPointsByRange(points, "2026-01-10", "2026-01-31");
    expect(filtered).toHaveLength(1);
    expect(buildExerciseFrequency(points)[0]!.sessions).toBe(3);
  });

  it("ranks movements with setups combined", () => {
    const points = [
      pt({ setId: "a", performedOn: "2026-01-05", weight: 100, reps: 5, variantId: "v1", variantName: "Barbell" }),
      pt({ setId: "b", performedOn: "2026-01-06", weight: 80, reps: 8, variantId: "v2", variantName: "Dumbbell" }),
      pt({
        setId: "c",
        performedOn: "2026-01-07",
        weight: 90,
        reps: 8,
        exerciseId: "ex2",
        exerciseName: "Curl",
        variantId: "v3",
        variantName: "Cable",
      }),
    ];
    const top = topMovementsBySessions(points, 5);
    expect(top[0]!.exerciseName).toBe("Bench Press");
    expect(top[0]!.sessions).toBe(2);
    expect(top[0]!.setups).toBe(2);
  });
});
