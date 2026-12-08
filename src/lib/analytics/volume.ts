import type { StrengthPoint } from "./types";

export interface WeekBucket {
  /** Monday of the ISO week (YYYY-MM-DD) */
  weekStart: string;
  sessionCount: number;
  setCount: number;
  volume: number;
  /** Distinct exercises touched that week */
  exerciseCount: number;
}

export interface FrequencyRow {
  exerciseId: string;
  exerciseName: string;
  sessions: number;
  sets: number;
  volume: number;
}

function mondayOf(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  const day = d.getUTCDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Weekly training load from strength points (lb/kg volume only). */
export function buildWeeklyVolume(points: StrengthPoint[]): WeekBucket[] {
  const map = new Map<
    string,
    { days: Set<string>; sets: number; volume: number; exercises: Set<string> }
  >();

  for (const p of points) {
    const week = mondayOf(p.performedOn);
    const cur = map.get(week) ?? {
      days: new Set<string>(),
      sets: 0,
      volume: 0,
      exercises: new Set<string>(),
    };
    cur.days.add(p.performedOn);
    cur.sets += 1;
    if (p.volume != null) cur.volume += p.volume;
    cur.exercises.add(p.exerciseId);
    map.set(week, cur);
  }

  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStart, v]) => ({
      weekStart,
      sessionCount: v.days.size,
      setCount: v.sets,
      volume: Math.round(v.volume),
      exerciseCount: v.exercises.size,
    }));
}

/** Per-exercise frequency/volume in the window (collapsed across variants for overview). */
export function buildExerciseFrequency(points: StrengthPoint[], limit = 15): FrequencyRow[] {
  const map = new Map<string, { name: string; days: Set<string>; sets: number; volume: number }>();
  for (const p of points) {
    const cur = map.get(p.exerciseId) ?? {
      name: p.exerciseName,
      days: new Set<string>(),
      sets: 0,
      volume: 0,
    };
    cur.days.add(p.performedOn);
    cur.sets += 1;
    if (p.volume != null) cur.volume += p.volume;
    map.set(p.exerciseId, cur);
  }
  return [...map.entries()]
    .map(([exerciseId, v]) => ({
      exerciseId,
      exerciseName: v.name,
      sessions: v.days.size,
      sets: v.sets,
      volume: Math.round(v.volume),
    }))
    .sort((a, b) => b.volume - a.volume || b.sessions - a.sessions)
    .slice(0, limit);
}

export function filterPointsByRange(
  points: StrengthPoint[],
  from?: string | null,
  to?: string | null,
): StrengthPoint[] {
  return points.filter((p) => {
    if (from && p.performedOn < from) return false;
    if (to && p.performedOn > to) return false;
    return true;
  });
}

/** Drop sparse chart noise: keep days with a real best weight or e1rm. */
export function sparsifySeriesForChart<T extends { bestWeight: number | null; bestE1rm: number | null }>(
  series: T[],
): T[] {
  return series.filter((p) => p.bestWeight != null || p.bestE1rm != null);
}
