import { todayIso } from "../workouts/paths";
import { detectPersonalRecords } from "./records";
import { comparabilityKey, type PlateauFlag, type StrengthPoint } from "./types";

export interface PlateauOptions {
  /** Days without a new e1RM/weight PR before flagging. Default 42. */
  minDays?: number;
  /** Minimum sessions in the lookback after the last PR. Default 3. */
  minSessions?: number;
  /** As-of date (ISO). Default today. */
  asOf?: string;
}

/**
 * Plateau = no new like-for-like weight or e1RM PR for minDays,
 * with at least minSessions attempts after the last PR.
 */
export function detectPlateaus(points: StrengthPoint[], opts: PlateauOptions = {}): PlateauFlag[] {
  const minDays = opts.minDays ?? 42;
  const minSessions = opts.minSessions ?? 3;
  const asOf = opts.asOf ?? todayIso();

  const prs = detectPersonalRecords(points).filter((r) => r.kind === "weight" || r.kind === "e1rm");
  const lastPr = new Map<string, { on: string; value: number; kind: "weight" | "e1rm"; unit: string | null; meta: StrengthPoint }>();

  for (const r of prs) {
    if (r.kind !== "weight" && r.kind !== "e1rm") continue;
    const k = `${r.comparabilityKey}::${r.kind}`;
    const prev = lastPr.get(k);
    if (!prev || r.achievedOn > prev.on || (r.achievedOn === prev.on && r.value >= prev.value)) {
      const sample = points.find((p) => p.setId === r.setId)!;
      lastPr.set(k, {
        on: r.achievedOn,
        value: r.value,
        kind: r.kind,
        unit: r.weightUnit,
        meta: sample,
      });
    }
  }

  const byKey = new Map<string, StrengthPoint[]>();
  for (const p of points) {
    const k = comparabilityKey(p.exerciseId, p.variantId);
    const list = byKey.get(k) ?? [];
    list.push(p);
    byKey.set(k, list);
  }

  const flags: PlateauFlag[] = [];
  for (const [mapKey, last] of lastPr) {
    // mapKey is `${exerciseId}::${variant|default}::${metric}`
    const parts = mapKey.split("::");
    const metric = parts[parts.length - 1] as "weight" | "e1rm";
    const key = parts.slice(0, -1).join("::");

    const series = byKey.get(key) ?? [];
    const after = series.filter((p) => p.performedOn > last.on && p.performedOn <= asOf);
    const sessionDays = new Set(after.map((p) => p.performedOn));
    if (sessionDays.size < minSessions) continue;

    const daysSince = daysBetween(last.on, asOf);
    if (daysSince < minDays) continue;

    let recentBest = 0;
    for (const p of after) {
      const v = metric === "e1rm" ? p.e1rmEstimated : p.weight;
      if (v != null && v > recentBest) recentBest = v;
    }

    flags.push({
      exerciseId: last.meta.exerciseId,
      exerciseName: last.meta.exerciseName,
      variantId: last.meta.variantId,
      variantName: last.meta.variantName,
      metric,
      lastPrOn: last.on,
      daysSincePr: daysSince,
      sessionsSincePr: sessionDays.size,
      bestValue: last.value,
      recentBest,
      weightUnit: last.unit,
    });
  }

  return flags.sort((a, b) => b.daysSincePr - a.daysSincePr);
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / 86_400_000));
}
