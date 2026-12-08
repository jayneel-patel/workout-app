/**
 * Deterministic alias / exercise-name normalisation (DATA_DICTIONARY § 2.4).
 * No stemming, no fuzzy matching — typos stay distinct until the user merges them.
 */
export function normalizeAlias(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[-–—]/g, " ")
    .replace(/[''`]/g, "")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    // Compound gym verbs so "pull-down" / "pull down" match "pulldown"
    .replace(/\bpull\s+downs?\b/g, "pulldown")
    .replace(/\bpush\s+downs?\b/g, "pushdown")
    .replace(/\s+/g, " ")
    .trim();
}

export function weightBasisForKind(
  kind: "external" | "bodyweight" | "added" | "unknown",
): "total" | "per_hand" | "per_side" | "added_to_bodyweight" | "bodyweight_only" | "assisted_offset" | "unresolved" {
  if (kind === "bodyweight") return "bodyweight_only";
  if (kind === "added") return "added_to_bodyweight";
  return "unresolved";
}

export function shouldExcludeFromStrength(input: {
  tags: string[];
  segmentKind: string;
  weightUnit: string;
  weightKind?: string;
}): boolean {
  const excludeTags = new Set([
    "spotter",
    "assisted",
    "partner_assisted",
    "failed",
    "partial",
    "pain_mention",
  ]);
  if (input.tags.some((t) => excludeTags.has(t))) return true;
  if (
    input.segmentKind === "unresolved_extra" ||
    input.segmentKind === "unresolved_chain" ||
    input.segmentKind === "partial"
  ) {
    return true;
  }
  // Unresolved unit blocks load-based analytics, except pure bodyweight reps
  if (input.weightUnit === "unresolved" && input.weightKind !== "bodyweight") return true;
  return false;
}
