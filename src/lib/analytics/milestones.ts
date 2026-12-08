import { detectPersonalRecords } from "./records";
import type { Milestone, StrengthPoint } from "./types";

/** Common barbell/DB round-number milestones (lb). */
export const ROUND_WEIGHTS_LB = [45, 95, 135, 185, 225, 275, 315, 365, 405];

export function detectMilestones(points: StrengthPoint[]): Milestone[] {
  const out: Milestone[] = [];
  const prs = detectPersonalRecords(points);

  for (const r of prs) {
    if (r.kind === "weight") {
      out.push({
        type: "weight_pr",
        exerciseId: r.exerciseId,
        exerciseName: r.exerciseName,
        variantId: r.variantId,
        variantName: r.variantName,
        achievedOn: r.achievedOn,
        value: r.value,
        secondaryValue: r.secondaryValue,
        weightUnit: r.weightUnit,
        sourceSetId: r.setId,
        label: `${r.exerciseName}${r.variantName ? ` · ${r.variantName}` : ""} weight PR ${r.value}${r.weightUnit ?? ""}`,
      });
    } else if (r.kind === "e1rm") {
      out.push({
        type: "e1rm_pr",
        exerciseId: r.exerciseId,
        exerciseName: r.exerciseName,
        variantId: r.variantId,
        variantName: r.variantName,
        achievedOn: r.achievedOn,
        value: r.value,
        secondaryValue: r.secondaryValue,
        weightUnit: r.weightUnit,
        sourceSetId: r.setId,
        label: `${r.exerciseName}${r.variantName ? ` · ${r.variantName}` : ""} e1RM PR ~${r.value}${r.weightUnit ?? ""}`,
      });
    } else if (r.kind === "reps") {
      out.push({
        type: "rep_pr",
        exerciseId: r.exerciseId,
        exerciseName: r.exerciseName,
        variantId: r.variantId,
        variantName: r.variantName,
        achievedOn: r.achievedOn,
        value: r.value,
        secondaryValue: null,
        weightUnit: null,
        sourceSetId: r.setId,
        label: `${r.exerciseName} rep PR ${r.value}`,
      });
    } else if (r.kind === "reps_at_weight") {
      out.push({
        type: "reps_at_weight_pr",
        exerciseId: r.exerciseId,
        exerciseName: r.exerciseName,
        variantId: r.variantId,
        variantName: r.variantName,
        achievedOn: r.achievedOn,
        value: r.value,
        secondaryValue: r.secondaryValue,
        weightUnit: r.weightUnit,
        sourceSetId: r.setId,
        label: `${r.exerciseName} ${r.value} reps @ ${r.secondaryValue}${r.weightUnit ?? ""}`,
      });
    }
  }

  // First time hitting round weights (like-for-like)
  const hit = new Set<string>();
  const sorted = [...points].sort((a, b) =>
    a.performedOn === b.performedOn ? a.setId.localeCompare(b.setId) : a.performedOn.localeCompare(b.performedOn),
  );
  for (const p of sorted) {
    if (p.weight == null || p.weightUnit !== "lb") continue;
    for (const target of ROUND_WEIGHTS_LB) {
      if (p.weight + 1e-6 < target) continue;
      const k = `${p.exerciseId}::${p.variantId ?? "default"}::${target}`;
      if (hit.has(k)) continue;
      hit.add(k);
      out.push({
        type: "round_weight",
        exerciseId: p.exerciseId,
        exerciseName: p.exerciseName,
        variantId: p.variantId,
        variantName: p.variantName,
        achievedOn: p.performedOn,
        value: target,
        secondaryValue: p.weight,
        weightUnit: "lb",
        sourceSetId: p.setId,
        label: `${p.exerciseName}${p.variantName ? ` · ${p.variantName}` : ""} first ${target} lb (${p.weight}×${p.reps})`,
      });
    }
  }

  return out.sort((a, b) => b.achievedOn.localeCompare(a.achievedOn));
}
