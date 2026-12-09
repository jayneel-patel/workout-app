import { describe, expect, it } from "vitest";

/** Pure label helper mirrored from suggestions (keeps unit test free of DB). */
function formatLabel(hit: {
  weight: number | null;
  reps: number | null;
  weightUnit: string | null;
  performedOn: string;
}): string {
  const w =
    hit.weight != null
      ? `${hit.weight}${hit.weightUnit === "lb" || hit.weightUnit === "kg" ? hit.weightUnit : ""}`
      : "BW";
  const r = hit.reps != null ? `× ${hit.reps}` : "";
  return `${w} ${r}`.trim() + ` · ${hit.performedOn}`;
}

describe("first-set suggestion labels", () => {
  it("formats weight × reps with date", () => {
    expect(
      formatLabel({ weight: 135, reps: 8, weightUnit: "lb", performedOn: "2026-03-01" }),
    ).toBe("135lb × 8 · 2026-03-01");
    expect(
      formatLabel({ weight: null, reps: 10, weightUnit: null, performedOn: "2025-06-01" }),
    ).toBe("BW × 10 · 2025-06-01");
  });
});
