import type pg from "pg";
import { loadStrengthPoints } from "./loadSegments";
import { detectMilestones } from "./milestones";
import { detectPlateaus } from "./plateaus";
import type { DateRange } from "./range";
import { currentRecords, detectPersonalRecords } from "./records";
import { buildProgressSeries, topMovementsBySessions } from "./series";
import type { Milestone, PersonalRecord, PlateauFlag, SeriesPoint, StrengthPoint } from "./types";
import {
  buildExerciseFrequency,
  buildWeeklyVolume,
  filterPointsByRange,
  sparsifySeriesForChart,
  type FrequencyRow,
  type WeekBucket,
} from "./volume";

export interface AnalyticsDashboard {
  range: DateRange;
  pointsCount: number;
  sessionCount: number;
  totalVolume: number;
  currentPrs: PersonalRecord[];
  recentMilestones: Milestone[];
  plateaus: PlateauFlag[];
  topMovements: { exerciseId: string; exerciseName: string; sessions: number; setups: number }[];
  featuredSeries: {
    name: string;
    exerciseId: string;
    exerciseName: string;
    variantId: string | null;
    series: SeriesPoint[];
  }[];
  weekly: WeekBucket[];
  frequency: FrequencyRow[];
}

export interface ExerciseSessionSummary {
  date: string;
  bestWeight: number | null;
  bestE1rm: number | null;
  volume: number | null;
  setups: string[];
  setCount: number;
}

export interface ExerciseAnalyticsSummary {
  sessions: number;
  sets: number;
  totalVolume: number;
  bestWeight: number | null;
  bestE1rm: number | null;
  weightUnit: string | null;
}

function sessionCount(points: StrengthPoint[]): number {
  return new Set(points.map((p) => p.performedOn)).size;
}

function totalVolume(points: StrengthPoint[]): number {
  let n = 0;
  for (const p of points) if (p.volume != null) n += p.volume;
  return Math.round(n);
}

function summarizeExercise(points: StrengthPoint[]): ExerciseAnalyticsSummary {
  let bestWeight: number | null = null;
  let bestE1rm: number | null = null;
  let weightUnit: string | null = null;
  for (const p of points) {
    if (p.weight != null && (bestWeight == null || p.weight > bestWeight)) {
      bestWeight = p.weight;
      weightUnit = p.weightUnit === "lb" || p.weightUnit === "kg" ? p.weightUnit : weightUnit;
    }
    if (p.e1rmEstimated != null && (bestE1rm == null || p.e1rmEstimated > bestE1rm)) {
      bestE1rm = Math.round(p.e1rmEstimated * 10) / 10;
      weightUnit = p.weightUnit === "lb" || p.weightUnit === "kg" ? p.weightUnit : weightUnit;
    }
  }
  return {
    sessions: sessionCount(points),
    sets: points.length,
    totalVolume: totalVolume(points),
    bestWeight,
    bestE1rm,
    weightUnit,
  };
}

function recentSessions(points: StrengthPoint[], limit = 10): ExerciseSessionSummary[] {
  const byDate = new Map<string, StrengthPoint[]>();
  for (const p of points) {
    const list = byDate.get(p.performedOn) ?? [];
    list.push(p);
    byDate.set(p.performedOn, list);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, limit)
    .map(([date, rows]) => {
      let bestWeight: number | null = null;
      let bestE1rm: number | null = null;
      let volume = 0;
      let hasVol = false;
      const setups = new Set<string>();
      for (const r of rows) {
        if (r.weight != null && (bestWeight == null || r.weight > bestWeight)) bestWeight = r.weight;
        if (r.e1rmEstimated != null && (bestE1rm == null || r.e1rmEstimated > bestE1rm)) {
          bestE1rm = Math.round(r.e1rmEstimated * 10) / 10;
        }
        if (r.volume != null) {
          volume += r.volume;
          hasVol = true;
        }
        if (r.variantName) setups.add(r.variantName);
      }
      return {
        date,
        bestWeight,
        bestE1rm,
        volume: hasVol ? Math.round(volume) : null,
        setups: [...setups],
        setCount: rows.length,
      };
    });
}

export async function getAnalyticsDashboard(
  client: pg.PoolClient,
  userId: string,
  range: DateRange,
  opts: {
    muscleGroup?: string;
    implement?: string;
    angle?: string;
    attachment?: string;
  } = {},
): Promise<AnalyticsDashboard> {
  const allPoints = await loadStrengthPoints(client, userId, {
    until: range.to,
    muscleGroup: opts.muscleGroup,
    implement: opts.implement,
    angle: opts.angle,
    attachment: opts.attachment,
  });
  const windowPoints = filterPointsByRange(allPoints, range.from, range.to);

  const allPrs = detectPersonalRecords(allPoints);
  const currentPrs = currentRecords(allPrs)
    .filter((r) => r.kind === "weight" || r.kind === "e1rm" || r.kind === "reps")
    .filter((r) => r.achievedOn >= range.from)
    .slice(0, 40);
  const recentMilestones = detectMilestones(allPoints)
    .filter((m) => m.type === "weight_pr" || m.type === "e1rm_pr" || m.type === "round_weight" || m.type === "rep_pr")
    .filter((m) => m.achievedOn >= range.from)
    .slice(0, 30);
  const plateaus = detectPlateaus(allPoints, { asOf: range.to }).slice(0, 25);
  const topMovements = topMovementsBySessions(windowPoints, 16);

  const featuredSeries = topMovements.slice(0, 4).map((t) => ({
    name: t.exerciseName,
    exerciseId: t.exerciseId,
    exerciseName: t.exerciseName,
    variantId: null as string | null,
    series: sparsifySeriesForChart(buildProgressSeries(windowPoints, t.exerciseId, undefined)),
  }));

  return {
    range,
    pointsCount: windowPoints.length,
    sessionCount: sessionCount(windowPoints),
    totalVolume: totalVolume(windowPoints),
    currentPrs,
    recentMilestones,
    plateaus,
    topMovements,
    featuredSeries,
    weekly: buildWeeklyVolume(windowPoints),
    frequency: buildExerciseFrequency(windowPoints, 12),
  };
}

export async function getExerciseAnalytics(
  client: pg.PoolClient,
  userId: string,
  exerciseId: string,
  variantId: string | null,
  opts: {
    range: DateRange;
    allVariants?: boolean;
    muscleGroup?: string;
    implement?: string;
    angle?: string;
    attachment?: string;
    grip?: string;
  },
): Promise<{
  series: SeriesPoint[];
  variantSeries: { label: string; variantId: string | null; series: SeriesPoint[] }[];
  records: PersonalRecord[];
  plateaus: PlateauFlag[];
  milestones: Milestone[];
  weekly: WeekBucket[];
  allVariants: boolean;
  summary: ExerciseAnalyticsSummary;
  recentSessions: ExerciseSessionSummary[];
  setupOptions: { implements: string[]; angles: string[]; attachments: string[]; grips: string[] };
}> {
  const points = await loadStrengthPoints(client, userId, {
    exerciseId,
    until: opts.range.to || undefined,
    muscleGroup: opts.muscleGroup,
    implement: opts.implement,
    angle: opts.angle,
    attachment: opts.attachment,
    grip: opts.grip,
  });
  const windowed = filterPointsByRange(points, opts.range.from, opts.range.to);
  const allVariants = !!opts.allVariants;

  const scoped =
    !allVariants && variantId
      ? windowed.filter((p) => (p.variantId ?? null) === variantId)
      : windowed;

  const records = currentRecords(detectPersonalRecords(scoped));
  const plateaus = detectPlateaus(scoped, { asOf: opts.range.to });
  const milestones = detectMilestones(scoped).slice(0, 40);

  let variantSeries: { label: string; variantId: string | null; series: SeriesPoint[] }[] = [];
  if (allVariants) {
    const keys = new Map<string | null, string>();
    for (const p of windowed) {
      if (!keys.has(p.variantId)) {
        keys.set(p.variantId, p.variantName ?? "Default");
      }
    }
    variantSeries = [...keys.entries()]
      .map(([vid, label]) => ({
        label,
        variantId: vid,
        series: buildProgressSeries(windowed, exerciseId, vid),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  const setupOptions = {
    implements: [...new Set(points.map((p) => p.implement).filter(Boolean) as string[])].sort(),
    angles: [...new Set(points.map((p) => p.angle ?? "flat"))].sort(),
    attachments: [...new Set(points.map((p) => p.attachment).filter(Boolean) as string[])].sort(),
    grips: [...new Set(points.map((p) => p.grip).filter(Boolean) as string[])].sort(),
  };

  return {
    series: sparsifySeriesForChart(
      allVariants
        ? buildProgressSeries(windowed, exerciseId, undefined)
        : buildProgressSeries(scoped, exerciseId, variantId ?? undefined),
    ),
    variantSeries: variantSeries.map((vs) => ({
      ...vs,
      series: sparsifySeriesForChart(vs.series),
    })),
    records,
    plateaus,
    milestones,
    weekly: buildWeeklyVolume(scoped),
    allVariants,
    summary: summarizeExercise(scoped),
    recentSessions: recentSessions(scoped, 12),
    setupOptions,
  };
}
