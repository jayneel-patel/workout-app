import { describe, expect, it } from "vitest";
import { classifyPplDay } from "../../src/lib/sessions/naming";

describe("suggest-today rotation signal", () => {
  it("classifies recent title muscles into PPL buckets used by suggestToday", () => {
    expect(classifyPplDay(["chest", "triceps"])).toBe("Push");
    expect(classifyPplDay(["biceps", "lats", "upper_back"])).toBe("Pull");
    expect(classifyPplDay(["quads", "hamstrings", "glutes"])).toBe("Legs");
  });
});
