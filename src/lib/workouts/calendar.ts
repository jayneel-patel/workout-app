import { isoWeekday } from "./paths";

const YEAR_MONTH = /^\d{4}-\d{2}$/;

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function isYearMonth(value: string): boolean {
  if (!YEAR_MONTH.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function yearMonthFromIso(iso: string): string {
  return iso.slice(0, 7);
}

export function parseYearMonth(value: string | undefined, fallbackIso: string): string {
  return value && isYearMonth(value) ? value : yearMonthFromIso(fallbackIso);
}

export function monthStartIso(yearMonth: string): string {
  return `${yearMonth}-01`;
}

export function nextMonthStartIso(yearMonth: string): string {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5, 7));
  if (month === 12) return `${year + 1}-01-01`;
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

export function shiftYearMonth(yearMonth: string, delta: number): string {
  const year = Number(yearMonth.slice(0, 4));
  const monthIndex = Number(yearMonth.slice(5, 7)) - 1 + delta;
  const next = new Date(Date.UTC(year, monthIndex, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthTitle(yearMonth: string): string {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5, 7));
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export interface MonthCell {
  iso: string | null;
  day: number | null;
}

/** Sunday-start month grid, padded with empty leading/trailing cells. */
export function buildMonthCells(yearMonth: string): MonthCell[] {
  const start = monthStartIso(yearMonth);
  const leading = isoWeekday(start);
  const daysInMonth = new Date(
    Date.UTC(Number(yearMonth.slice(0, 4)), Number(yearMonth.slice(5, 7)), 0),
  ).getUTCDate();

  const cells: MonthCell[] = [];
  for (let i = 0; i < leading; i++) cells.push({ iso: null, day: null });
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: `${yearMonth}-${String(day).padStart(2, "0")}`,
      day,
    });
  }
  while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
  return cells;
}

export function defaultSelectedDay(yearMonth: string, today: string, workoutDays: string[]): string {
  if (yearMonthFromIso(today) === yearMonth) return today;
  const inMonth = workoutDays.filter((d) => d.startsWith(yearMonth)).sort();
  return inMonth[inMonth.length - 1] ?? monthStartIso(yearMonth);
}
