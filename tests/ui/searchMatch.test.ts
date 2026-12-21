import { describe, expect, it } from "vitest";
import { matchesSearch } from "../../src/lib/ui/searchMatch";

describe("matchesSearch", () => {
  it("finds a movement from the start of a typed name", () => {
    expect(matchesSearch({ value: "1", label: "Cardio" }, "card")).toBe(true);
    expect(matchesSearch({ value: "1", label: "Cardio" }, "cardio")).toBe(true);
  });

  it("matches an attachment inside a setup name", () => {
    expect(matchesSearch({ value: "v", label: "Cable · Rope · Hammer" }, "rope")).toBe(true);
  });

  it("matches an alias stored as extra search text", () => {
    expect(
      matchesSearch({ value: "1", label: "Lat Pulldown", searchText: "MAG Short Lat Pulldown" }, "mag short"),
    ).toBe(true);
  });

  it("hides options that do not contain the typed words", () => {
    expect(matchesSearch({ value: "1", label: "Bench Press" }, "cardio")).toBe(false);
  });
});
