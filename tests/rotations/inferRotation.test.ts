import { describe, expect, it } from "vitest";
import {
  inferSequenceRotation,
  inferWeekdayRotation,
  nextPosition,
  strictTemplateForTitle,
} from "../../src/lib/rotations/inferRotation";
import type { TemplateRow } from "../../src/lib/templates/templates";

function template(id: string, name: string): TemplateRow {
  return {
    id,
    name,
    muscleGroups: [],
    notes: null,
    exerciseCount: 4,
    createdAt: "2026-01-01",
  };
}

const plans = [
  template("back", "Biceps, Back"),
  template("chest", "Chest, Triceps"),
  template("shoulders", "Shoulders, Back"),
];

describe("rotation inference", () => {
  it("matches a plan only when the usual title is that plan", () => {
    expect(strictTemplateForTitle(plans, "Back + Biceps")?.id).toBe("back");
    expect(
      strictTemplateForTitle(
        [...plans, template("chest-plus", "Chest + Triceps")],
        "Chest, Triceps",
      )?.id,
    ).toBe("chest");
    expect(strictTemplateForTitle(plans, "Chest + Arms")?.id).toBe("chest");
    expect(strictTemplateForTitle(plans, "Chest")).toBeNull();
    expect(strictTemplateForTitle(plans, "Cardio")).toBeNull();
  });

  it("builds a weekday split and keeps cardio as a label without a plan", () => {
    const history = [
      ...Array.from({ length: 6 }, (_, i) => ({ title: "Biceps, Back", performedOn: `2026-01-${5 + i * 7}`, weekday: 1 })),
      ...Array.from({ length: 6 }, (_, i) => ({ title: "Chest, Triceps", performedOn: `2026-01-${6 + i * 7}`, weekday: 2 })),
      ...Array.from({ length: 4 }, (_, i) => ({ title: "Cardio", performedOn: `2026-01-${7 + i * 7}`, weekday: 3 })),
      ...Array.from({ length: 6 }, (_, i) => ({ title: "Shoulders, Back", performedOn: `2026-01-${8 + i * 7}`, weekday: 4 })),
    ];
    const inferred = inferWeekdayRotation(plans, history);
    expect(inferred?.rules.mode).toBe("weekday");
    expect(inferred?.steps.map((s) => s.templateName)).toEqual([
      "Biceps, Back",
      "Chest, Triceps",
      "Shoulders, Back",
    ]);
    expect(inferred?.rules.weekdays?.find((d) => d.weekday === 3)).toMatchObject({
      label: "Cardio",
      templateId: null,
    });
  });

  it("falls back to a sequence when weekday habits are thin", () => {
    const inferred = inferSequenceRotation(plans, ["shoulders", "back"]);
    expect(inferred?.steps.map((s) => s.templateId)).toEqual(["shoulders", "back", "chest"]);
  });

  it("wraps the sequence after the last step", () => {
    expect(nextPosition(3, 3)).toEqual({ position: 1, wrapped: true });
    expect(nextPosition(1, 3)).toEqual({ position: 2, wrapped: false });
  });
});
