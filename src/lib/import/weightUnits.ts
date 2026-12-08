/**
 * Resolve logged weight units for analytics.
 * Notes are lb-first for this user; cable stack setups become stack_index via variants later.
 */
export type WeightUnit = "lb" | "kg" | "stack_index" | "plate_count" | "unresolved";
export type WeightKind = "external" | "bodyweight" | "added" | "unknown";
export type PreferredUnit = "lb" | "kg";

export function resolveWeightUnit(input: {
  weightKind: WeightKind;
  weightLogged: number | null;
  preferredUnit?: PreferredUnit;
  variantUnit?: WeightUnit | null;
  exerciseDefaultUnit?: WeightUnit | null;
}): WeightUnit {
  if (input.variantUnit && input.variantUnit !== "unresolved") return input.variantUnit;
  if (input.exerciseDefaultUnit && input.exerciseDefaultUnit !== "unresolved") {
    return input.exerciseDefaultUnit;
  }
  if (input.weightKind === "bodyweight" && (input.weightLogged == null || input.weightLogged === 0)) {
    // Reps-only bodyweight — unit unused for load, but keep preferred for schema consistency
    return input.preferredUnit ?? "lb";
  }
  if (input.weightKind === "external" || input.weightKind === "added" || input.weightKind === "unknown") {
    if (input.weightLogged == null) return "unresolved";
    return input.preferredUnit ?? "lb";
  }
  return input.preferredUnit ?? "lb";
}
