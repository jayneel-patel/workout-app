import { describe, expect, it } from "vitest";
import { classifyPplDay } from "../../src/lib/sessions/naming";
import {
  collapseWeekdayKey,
  dominantWeekdayTitle,
  matchTemplateForTitle,
  normalizeTitleKey,
} from "../../src/lib/sessions/suggestToday";
import { isoWeekday, isoWeekdayName, todayIso } from "../../src/lib/workouts/paths";

describe("suggest-today rotation signal", () => {
  it("classifies recent title muscles into PPL buckets used by suggestToday", () => {
    expect(classifyPplDay(["chest", "triceps"])).toBe("Push");
    expect(classifyPplDay(["biceps", "lats", "upper_back"])).toBe("Pull");
    expect(classifyPplDay(["quads", "hamstrings", "glutes"])).toBe("Legs");
  });
});

describe("weekday habit signal", () => {
  it("picks Shoulders, Back when that title dominates Thursdays", () => {
    const dominant = dominantWeekdayTitle([
      { title: "Shoulders, Back", count: 14 },
      { title: "Back, Shoulders", count: 1 },
      { title: "Shoulders", count: 1 },
    ]);
    expect(dominant?.title).toBe("Shoulders, Back");
    expect(dominant!.count).toBeGreaterThanOrEqual(14);
  });

  it("collapses Cardio variants for Wednesday-style history", () => {
    expect(collapseWeekdayKey("Cardio, Abs")).toBe("cardio");
    const dominant = dominantWeekdayTitle([
      { title: "Cardio", count: 1 },
      { title: "Cardio, Abs", count: 2 },
      { title: "Cardio, Random", count: 1 },
      { title: "Cardio, Tricep, Abs", count: 1 },
      { title: "Biceps, Triceps, Cardio", count: 1 },
      { title: "Chest, Triceps", count: 3 },
    ]);
    expect(dominant?.title).toBe("Cardio");
    expect(dominant!.count).toBeGreaterThanOrEqual(5);
  });

  it("ignores one-off titles", () => {
    expect(dominantWeekdayTitle([{ title: "Random", count: 1 }])).toBeNull();
  });
});

describe("template title matching", () => {
  const templates = [
    { id: "1", name: "Shoulders, Back", exerciseCount: 4, muscleGroups: [] as never[] },
    { id: "2", name: "Chest, Triceps", exerciseCount: 5, muscleGroups: [] as never[] },
    { id: "3", name: "Biceps, Back", exerciseCount: 4, muscleGroups: [] as never[] },
  ];

  it("matches exact and near titles", () => {
    expect(matchTemplateForTitle(templates as never, "Shoulders, Back")?.name).toBe("Shoulders, Back");
    expect(matchTemplateForTitle(templates as never, "Back, Shoulders")?.name).toBe("Shoulders, Back");
    expect(normalizeTitleKey("Chest + Triceps")).toBe("chest, triceps");
    expect(normalizeTitleKey("Chest and Arms")).toBe("chest, arms");
    expect(matchTemplateForTitle(templates as never, "Arms, Chest")?.name).toBe("Chest, Triceps");
    expect(matchTemplateForTitle(templates as never, "Chest and Arms")?.name).toBe("Chest, Triceps");
  });
});

describe("calendar helpers", () => {
  it("treats ISO dates as calendar weekdays", () => {
    expect(isoWeekday("2026-12-10")).toBe(4);
    expect(isoWeekdayName("2026-12-10")).toBe("Thursday");
    expect(isoWeekday("2026-12-09")).toBe(3);
    expect(isoWeekdayName("2026-12-09")).toBe("Wednesday");
  });

  it("todayIso uses America/New_York", () => {
    expect(todayIso("America/New_York")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
