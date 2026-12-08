import { describe, expect, it } from "vitest";
import { canMergeNames, sameMovement } from "../../src/lib/exercises/mergeRules";

describe("canMergeNames", () => {
  it("merges bar/barbell/flat into plain bench press", () => {
    expect(canMergeNames("Bench Press", "Barbell Bench Press")).toBe(true);
    expect(canMergeNames("Bench Press", "Bar Bench Press")).toBe(true);
    expect(canMergeNames("Bench Press", "Flat Bench Press")).toBe(true);
  });

  it("keeps incline / decline / dumbbell / smith separate from plain bench", () => {
    expect(canMergeNames("Bench Press", "Incline Bench Press")).toBe(false);
    expect(canMergeNames("Bench Press", "Decline Bench Press")).toBe(false);
    expect(canMergeNames("Bench Press", "Dumbbell Bench Press")).toBe(false);
    expect(canMergeNames("Bench Press", "Smith Bench Press")).toBe(false);
  });

  it("keeps machine vs normal and plate vs normal separate", () => {
    expect(canMergeNames("Lat Pulldown", "Lat Pulldown Machine")).toBe(false);
    expect(canMergeNames("Lat Pulldown", "Machine Lat Pulldown")).toBe(false);
    expect(canMergeNames("Lat Pulldown", "Plate Lat Pulldown")).toBe(false);
    expect(canMergeNames("Lat Pulldown", "Plate Machine Lat Pulldown")).toBe(false);
  });

  it("keeps smith vs bar separate", () => {
    expect(canMergeNames("Bench Press", "Smith Bench Press")).toBe(false);
    expect(canMergeNames("Shoulder Press", "Smith Shoulder Press")).toBe(false);
  });

  it("allows same-equipment word-order variants", () => {
    expect(sameMovement("Chest Fly Machine", "Machine Chest Fly")).toBe(true);
    expect(canMergeNames("Chest Fly Machine", "Machine Chest Fly")).toBe(true);
  });

  it("keeps cable hammer vs plain hammer separate", () => {
    expect(canMergeNames("Hammer Curl", "Cable Hammer Curl")).toBe(false);
    expect(canMergeNames("Cable Rope Hammer Curl", "Cable Hammer Curl")).toBe(false);
  });
});
