import { comparabilityKey, type PersonalRecord, type StrengthPoint } from "./types";

/** Detect all-time PRs chronologically (first time a new peak is hit). */
export function detectPersonalRecords(points: StrengthPoint[]): PersonalRecord[] {
  const bestWeight = new Map<string, number>();
  const bestE1rm = new Map<string, number>();
  const bestRepsBw = new Map<string, number>();
  const bestRepsAtWeight = new Map<string, number>();
  const out: PersonalRecord[] = [];

  const sorted = [...points].sort((a, b) =>
    a.performedOn === b.performedOn ? a.setId.localeCompare(b.setId) : a.performedOn.localeCompare(b.performedOn),
  );

  for (const p of sorted) {
    const key = comparabilityKey(p.exerciseId, p.variantId);
    const unit = p.weightUnit === "lb" || p.weightUnit === "kg" ? p.weightUnit : null;

    if (p.weightKind === "bodyweight" && p.reps != null) {
      const prev = bestRepsBw.get(key) ?? 0;
      if (p.reps > prev) {
        bestRepsBw.set(key, p.reps);
        out.push({
          kind: "reps",
          exerciseId: p.exerciseId,
          exerciseName: p.exerciseName,
          variantId: p.variantId,
          variantName: p.variantName,
          value: p.reps,
          secondaryValue: null,
          weightUnit: null,
          achievedOn: p.performedOn,
          setId: p.setId,
          comparabilityKey: key,
        });
      }
      continue;
    }

    if (p.weight != null && p.reps != null && unit) {
      const prevW = bestWeight.get(key) ?? 0;
      if (p.weight > prevW) {
        bestWeight.set(key, p.weight);
        out.push({
          kind: "weight",
          exerciseId: p.exerciseId,
          exerciseName: p.exerciseName,
          variantId: p.variantId,
          variantName: p.variantName,
          value: p.weight,
          secondaryValue: p.reps,
          weightUnit: unit,
          achievedOn: p.performedOn,
          setId: p.setId,
          comparabilityKey: key,
        });
      }

      const rwKey = `${key}::${p.weight}`;
      const prevR = bestRepsAtWeight.get(rwKey) ?? 0;
      if (p.reps > prevR) {
        bestRepsAtWeight.set(rwKey, p.reps);
        out.push({
          kind: "reps_at_weight",
          exerciseId: p.exerciseId,
          exerciseName: p.exerciseName,
          variantId: p.variantId,
          variantName: p.variantName,
          value: p.reps,
          secondaryValue: p.weight,
          weightUnit: unit,
          achievedOn: p.performedOn,
          setId: p.setId,
          comparabilityKey: key,
        });
      }
    }

    if (p.e1rmEstimated != null && unit) {
      const prevE = bestE1rm.get(key) ?? 0;
      if (p.e1rmEstimated > prevE + 0.05) {
        bestE1rm.set(key, p.e1rmEstimated);
        out.push({
          kind: "e1rm",
          exerciseId: p.exerciseId,
          exerciseName: p.exerciseName,
          variantId: p.variantId,
          variantName: p.variantName,
          value: p.e1rmEstimated,
          secondaryValue: p.weight,
          weightUnit: unit,
          achievedOn: p.performedOn,
          setId: p.setId,
          comparabilityKey: key,
        });
      }
    }
  }

  return out;
}

/** Current (latest) PRs only — one per kind per comparability key. */
export function currentRecords(all: PersonalRecord[]): PersonalRecord[] {
  const latest = new Map<string, PersonalRecord>();
  for (const r of all) {
    const k = `${r.comparabilityKey}::${r.kind}${r.kind === "reps_at_weight" ? `::${r.secondaryValue}` : ""}`;
    const prev = latest.get(k);
    if (!prev || r.achievedOn > prev.achievedOn || (r.achievedOn === prev.achievedOn && r.value > prev.value)) {
      latest.set(k, r);
    }
  }
  return [...latest.values()].sort((a, b) => b.achievedOn.localeCompare(a.achievedOn));
}
