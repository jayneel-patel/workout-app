import { describe, expect, it } from "vitest";
import { editDistance, nearSubset, sameTokenBag, tokenKey } from "../../src/lib/exercises/keys";

describe("tokenKey / sameTokenBag", () => {
  it("treats word-order variants as the same", () => {
    expect(tokenKey("EZ Preacher Curl")).toBe(tokenKey("Preacher EZ Curl"));
    expect(sameTokenBag("EZ Preacher Curl", "Preacher EZ Curl")).toBe(true);
  });

  it("keeps MAG wide vs short distinct", () => {
    expect(sameTokenBag("MAG Wide Lat Pulldown", "MAG Short Lat Pulldown")).toBe(false);
  });
});

describe("nearSubset", () => {
  it("matches incline bench ⊂ incline bench press", () => {
    expect(nearSubset("Incline Bench", "Incline Bench Press")).toBe(true);
  });

  it("does not match unrelated names", () => {
    expect(nearSubset("Bench Press", "Cable Curl")).toBe(false);
  });
});

describe("editDistance", () => {
  it("flags dumbell/dumbbell", () => {
    expect(editDistance("Dumbell Curl", "Dumbbell Curl")).toBe(1);
  });
});
