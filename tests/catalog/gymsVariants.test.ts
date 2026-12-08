import { describe, expect, it } from "vitest";
import { normalizeLocationKey, resolveGymName } from "../../src/lib/catalog/gyms";
import {
  embeddedVariantFromExerciseName,
  normalizeVariantLabel,
  variantSpecForLabel,
} from "../../src/lib/catalog/variants";

describe("gyms", () => {
  it("maps known location spellings", () => {
    expect(resolveGymName("(HOME GYM)")).toBe("Home Gym");
    expect(resolveGymName("School Gym")).toBe("School Gym");
    expect(resolveGymName("Mark Gym")).toBe("Mark Gym Philly");
    expect(resolveGymName("Drexel")).toBe("Drexel");
  });

  it("normalizes keys", () => {
    expect(normalizeLocationKey("  (Home Gym) ")).toBe("home gym");
  });
});

describe("variants", () => {
  it("normalizes MAG / station / cable labels", () => {
    expect(normalizeVariantLabel("Mag Short")).toBe("MAG Short");
    expect(normalizeVariantLabel("Max Grip Wide")).toBe("MAG Wide");
    expect(normalizeVariantLabel("2")).toBe("#2");
    expect(normalizeVariantLabel("#1")).toBe("#1");
    expect(normalizeVariantLabel("V Handle Thing")).toBe("V Handle");
    expect(normalizeVariantLabel("8W x 4H")).toBe("8W x 4H");
    expect(normalizeVariantLabel("cardio — unnamed")).toBeNull();
  });

  it("builds specs with stack unit for cable setups", () => {
    expect(variantSpecForLabel("Stop 4H & 7W")?.weightUnit).toBe("stack_index");
    expect(variantSpecForLabel("MAG Short")?.comparabilityGroup).toBe("mag:MAG Short");
  });

  it("reads embedded cues from exercise names", () => {
    expect(embeddedVariantFromExerciseName("Lat Pulldown MAG Wide")?.name).toBe("MAG Wide");
    expect(embeddedVariantFromExerciseName("Chest Fly (#1)")?.name).toBe("#1");
    expect(embeddedVariantFromExerciseName("Plate Machine Row")?.name).toBe("Plate-loaded");
    expect(embeddedVariantFromExerciseName("Smith Squat")?.name).toBe("Smith");
  });
});
