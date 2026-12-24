import { monthStartIso, nextMonthStartIso } from "../workouts/calendar";
import type { DailyMetric } from "./metrics";

export type DayFood = {
  calories: number | null;
  weight: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  target: number | null;
};

function addDaysBefore(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function monthEndIso(yearMonth: string): string {
  return addDaysBefore(nextMonthStartIso(yearMonth));
}

export function monthDays(yearMonth: string): string[] {
  const start = monthStartIso(yearMonth);
  const end = monthEndIso(yearMonth);
  const days: string[] = [];
  let cursor = start;
  while (cursor <= end) {
    days.push(cursor);
    const date = new Date(`${cursor}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    cursor = date.toISOString().slice(0, 10);
  }
  return days;
}

export function foodByDayFromMetrics(
  yearMonth: string,
  metrics: DailyMetric[],
  target: number | null,
): Record<string, DayFood> {
  const foodByDay: Record<string, DayFood> = {};
  for (const day of metrics) {
    foodByDay[day.metricDate] = {
      calories: day.calories,
      weight: day.morningWeight,
      proteinG: day.proteinG,
      carbsG: day.carbsG,
      fatG: day.fatG,
      target,
    };
  }
  if (target != null) {
    for (const iso of monthDays(yearMonth)) {
      foodByDay[iso] ??= {
        calories: null,
        weight: null,
        proteinG: null,
        carbsG: null,
        fatG: null,
        target,
      };
    }
  }
  return foodByDay;
}

export function macroLine(food: {
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
}): string | null {
  const bits = [
    food.proteinG != null ? `${food.proteinG} g protein` : null,
    food.carbsG != null ? `${food.carbsG} g carbs` : null,
    food.fatG != null ? `${food.fatG} g fat` : null,
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}
