import { describe, expect, it } from "vitest";
import { epleyE1rm } from "../../src/lib/analytics/e1rm";
import { detectMilestones } from "../../src/lib/analytics/milestones";
import { detectPlateaus } from "../../src/lib/analytics/plateaus";
import { currentRecords, detectPersonalRecords } from "../../src/lib/analytics/records";
import type { StrengthPoint } from "../../src/lib/analytics/types";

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

describe("epleyE1rm", () => {
  it("returns weight for singles and estimates for multi-rep", () => {
    expect(epleyE1rm(225, 1)).toBe(225);
    expect(epleyE1rm(185, 5)).toBe(215.8);
  });
});

describe("detectPersonalRecords", () => {
  it("emits chronological weight and e1rm PRs", () => {
    const points = [
      pt({ setId: "a", performedOn: "2024-01-01", weight: 135, reps: 5 }),
      pt({ setId: "b", performedOn: "2024-02-01", weight: 155, reps: 5 }),
      pt({ setId: "c", performedOn: "2024-03-01", weight: 155, reps: 8 }),
    ];
    const prs = detectPersonalRecords(points);
    expect(prs.filter((r) => r.kind === "weight").map((r) => r.value)).toEqual([135, 155]);
    expect(currentRecords(prs).some((r) => r.kind === "weight" && r.value === 155)).toBe(true);
  });
});

describe("detectPlateaus", () => {
  it("flags when no new PR for long enough with continued sessions", () => {
    const points = [
      pt({ setId: "a", performedOn: "2024-01-01", weight: 200, reps: 5 }),
      pt({ setId: "b", performedOn: "2024-02-01", weight: 195, reps: 5 }),
      pt({ setId: "c", performedOn: "2024-03-01", weight: 190, reps: 5 }),
      pt({ setId: "d", performedOn: "2024-04-01", weight: 185, reps: 5 }),
    ];
    const flags = detectPlateaus(points, { minDays: 40, minSessions: 3, asOf: "2024-04-15" });
    expect(flags.some((f) => f.metric === "weight" && f.lastPrOn === "2024-01-01")).toBe(true);
  });
});

describe("detectMilestones", () => {
  it("records first round-weight hits", () => {
    const points = [
      pt({ setId: "a", performedOn: "2024-01-01", weight: 130, reps: 5 }),
      pt({ setId: "b", performedOn: "2024-02-01", weight: 135, reps: 3 }),
      pt({ setId: "c", performedOn: "2024-03-01", weight: 140, reps: 3 }),
    ];
    const ms = detectMilestones(points).filter((m) => m.type === "round_weight" && m.value === 135);
    expect(ms).toHaveLength(1);
    expect(ms[0]!.achievedOn).toBe("2024-02-01");
  });
});
