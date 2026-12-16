import { describe, expect, it } from "vitest";
import { matchVariantId } from "../../src/lib/sessions/matchVariant";

describe("matchVariantId", () => {
  const variants = [
    { id: "1", name: "Dumbbell" },
    { id: "2", name: "Cable" },
    { id: "3", name: "Cable · 8W x 4H" },
    { id: "4", name: "Smith" },
  ];

  it("keeps an existing variant id", () => {
    expect(matchVariantId(variants, { variantId: "4" })).toBe("4");
  });

  it("matches by variant name", () => {
    expect(matchVariantId(variants, { variantName: "Smith" })).toBe("4");
  });

  it("infers from original import label, preferring the most specific setup", () => {
    expect(
      matchVariantId(variants, { originalLabel: "Cable Rear Delt Fly (8W x 4H)" }),
    ).toBe("3");
    expect(matchVariantId(variants, { originalLabel: "Dumbbell Lateral Raise" })).toBe("1");
  });
});
