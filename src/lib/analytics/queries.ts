import type pg from "pg";
import { loadStrengthPoints } from "./loadSegments";
import { detectMilestones } from "./milestones";
import { detectPlateaus } from "./plateaus";
import type { DateRange } from "./range";
import { currentRecords, detectPersonalRecords } from "./records";
import { buildProgressSeries, topExercisesBySessions } from "./series";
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
  topExercises: { exerciseId: string; exerciseName: string; name: string; sessions: number; key: string }[];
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

function parseKey(key: string): { exerciseId: string; variantId: string | null } {
  const [exerciseId, variantPart] = key.split("::");
  return {
    exerciseId: exerciseId!,
    variantId: !variantPart || variantPart === "default" ? null : variantPart,
  };
}

function sessionCount(points: StrengthPoint[]): number {
  return new Set(points.map((p) => p.performedOn)).size;
}

function totalVolume(points: StrengthPoint[]): number {
  let n = 0;
  for (const p of points) if (p.volume != null) n += p.volume;
  return Math.round(n);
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
  // Analytics history is floored at 2025-01-01; window further narrows charts.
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
  const topExercises = topExercisesBySessions(windowPoints, 8);

  const featuredSeries = topExercises.slice(0, 4).map((t) => {
    const { exerciseId, variantId } = parseKey(t.key);
    return {
      name: t.name,
      exerciseId,
      exerciseName: t.exerciseName,
      variantId,
      series: sparsifySeriesForChart(buildProgressSeries(windowPoints, exerciseId, variantId)),
    };
  });

  return {
    range,
    pointsCount: windowPoints.length,
    sessionCount: sessionCount(windowPoints),
    totalVolume: totalVolume(windowPoints),
    currentPrs,
    recentMilestones,
    plateaus,
    topExercises,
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
  },
): Promise<{
  series: SeriesPoint[];
  /** When allVariants: one series per variant, labelled not comparable */
  variantSeries: { label: string; variantId: string | null; series: SeriesPoint[] }[];
  records: PersonalRecord[];
  plateaus: PlateauFlag[];
  milestones: Milestone[];
  weekly: WeekBucket[];
  allVariants: boolean;
  setupOptions: { implements: string[]; angles: string[]; attachments: string[] };
}> {
  const points = await loadStrengthPoints(client, userId, {
    exerciseId,
    until: opts.range.to || undefined,
    muscleGroup: opts.muscleGroup,
    implement: opts.implement,
    angle: opts.angle,
    attachment: opts.attachment,
  });
  const windowed = filterPointsByRange(points, opts.range.from, opts.range.to);
  const allVariants = !!opts.allVariants;

  // When a specific variant UUID is passed, lock to it; otherwise attribute filters already applied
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
    variantSeries = [...keys.entries()].map(([vid, label]) => ({
      label,
      variantId: vid,
      series: buildProgressSeries(windowed, exerciseId, vid),
    }));
  }

  const setupOptions = {
    implements: [...new Set(points.map((p) => p.implement).filter(Boolean) as string[])].sort(),
    angles: [...new Set(points.map((p) => p.angle ?? "flat"))].sort(),
    attachments: [...new Set(points.map((p) => p.attachment).filter(Boolean) as string[])].sort(),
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
    setupOptions,
  };
}
