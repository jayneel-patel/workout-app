import { describe, expect, it } from "vitest";
import { normalizeAlias, shouldExcludeFromStrength, weightBasisForKind } from "../../src/lib/import/normalize";

describe("normalizeAlias", () => {
  it("strips parentheticals and punctuation, lowercases", () => {
    expect(normalizeAlias("Cable Rear Delt Fly (8W x 4H)")).toBe("cable rear delt fly");
    expect(normalizeAlias("Dumbell Curl")).toBe("dumbell curl");
    expect(normalizeAlias("Lat-Pulldown")).toBe("lat pulldown");
  });

  it("collapses pull/push down variants", () => {
    expect(normalizeAlias("Lat Pull-down")).toBe("lat pulldown");
    expect(normalizeAlias("Tricep Push Down")).toBe("tricep pushdown");
  });
});

describe("weightBasisForKind", () => {
  it("maps known kinds and leaves external unresolved", () => {
    expect(weightBasisForKind("bodyweight")).toBe("bodyweight_only");
    expect(weightBasisForKind("added")).toBe("added_to_bodyweight");
    expect(weightBasisForKind("external")).toBe("unresolved");
  });
});

describe("shouldExcludeFromStrength", () => {
  it("excludes tagged, unresolved segments, or unresolved-unit load rows", () => {
    expect(
      shouldExcludeFromStrength({ tags: ["spotter"], segmentKind: "main", weightUnit: "lb" }),
    ).toBe(true);
    expect(
      shouldExcludeFromStrength({ tags: [], segmentKind: "unresolved_extra", weightUnit: "lb" }),
    ).toBe(true);
    expect(
      shouldExcludeFromStrength({ tags: [], segmentKind: "partial", weightUnit: "lb" }),
    ).toBe(true);
    expect(
      shouldExcludeFromStrength({ tags: [], segmentKind: "main", weightUnit: "unresolved" }),
    ).toBe(true);
    expect(
      shouldExcludeFromStrength({
        tags: [],
        segmentKind: "main",
        weightUnit: "unresolved",
        weightKind: "bodyweight",
      }),
    ).toBe(false);
    expect(
      shouldExcludeFromStrength({ tags: [], segmentKind: "main", weightUnit: "lb" }),
    ).toBe(false);
  });
});
