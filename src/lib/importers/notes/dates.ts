export const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const MONTH_PATTERN = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)[a-z]*";

export interface ParsedDateLine {
  month: number;
  day: number;
  year: number | null;
  /** Additional dates on the same line (e.g. "August 7, August 8") */
  extras: { month: number; day: number; year: number | null }[];
}

const SINGLE = new RegExp(
  `^${MONTH_PATTERN}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?$`,
  "i",
);

export function parseDateLine(line: string): ParsedDateLine | null {
  const text = line.trim();
  const single = text.match(SINGLE);
  if (single) {
    return {
      month: MONTHS[single[1]!.toLowerCase()]!,
      day: Number(single[2]),
      year: single[3] ? Number(single[3]) : null,
      extras: [],
    };
  }
  // "August 7, August 8" — multiple dates on one line
  const pieces = text.split(/\s*(?:,|&|\+)\s*(?=(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))/i);
  if (pieces.length > 1) {
    const parsed = pieces.map((p) => p.trim().match(SINGLE));
    if (parsed.every(Boolean)) {
      const dates = parsed.map((mm) => ({
        month: MONTHS[mm![1]!.toLowerCase()]!,
        day: Number(mm![2]),
        year: mm![3] ? Number(mm![3]) : null,
      }));
      const [first, ...extras] = dates;
      return { ...first!, extras };
    }
  }
  return null;
}

export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const WEEKDAY_ONLY = /^(Mon|Tues?|Wed(?:nes)?|Thu(?:rs?)?|Fri|Sat(?:ur)?|Sun)(?:day)?\s*$/i;
const WEEKDAY_PLUS = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+(\S.*)$/i;

export function parseWeekdayLine(line: string): { weekday: string; trailing: string | null } | null {
  const text = line.trim();
  if (WEEKDAY_ONLY.test(text)) return { weekday: text, trailing: null };
  const m = text.match(WEEKDAY_PLUS);
  if (m) return { weekday: m[1]!, trailing: m[2]!.trim() };
  return null;
}

export function weekdayIndex(name: string): number | null {
  const lower = name.toLowerCase();
  const idx = WEEKDAYS.findIndex((d) => d.startsWith(lower.slice(0, 3)));
  return idx >= 0 ? idx : null;
}

export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function dayOfWeek(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}
