export interface AppleHealthDay {
  date: string;
  morningWeight: number | null;
  weightUnit: "lb" | "kg" | null;
  calories: number | null;
  steps: number | null;
  sleepMinutes: number | null;
}

const RECORD = /<Record\b([^>]*)\/?>/g;
const ATTR = /([A-Za-z:]+)="([^"]*)"/g;

function attrs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of raw.matchAll(ATTR)) out[match[1]!] = match[2]!;
  return out;
}

function dayOf(value: string | undefined): string | null {
  if (!value || value.length < 10) return null;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function num(value: string | undefined): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseAppleDate(value: string): number {
  const match = value.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/);
  if (!match) return Date.parse(value);
  return Date.parse(`${match[1]}T${match[2]}${match[3]}:${match[4]}`);
}

function minutesBetween(start: string | undefined, end: string | undefined): number | null {
  if (!start || !end) return null;
  const a = parseAppleDate(start);
  const b = parseAppleDate(end);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return null;
  return Math.round((b - a) / 60000);
}

function ensure(map: Map<string, AppleHealthDay>, date: string): AppleHealthDay {
  const existing = map.get(date);
  if (existing) return existing;
  const created: AppleHealthDay = {
    date,
    morningWeight: null,
    weightUnit: null,
    calories: null,
    steps: null,
    sleepMinutes: null,
  };
  map.set(date, created);
  return created;
}

/** Pull daily weight, food calories, steps, and sleep from an Apple Health export.xml. */
export function parseAppleHealthXml(xml: string, fromDate?: string): AppleHealthDay[] {
  if (!xml.includes("HKQuantityTypeIdentifier") && !xml.includes("HKCategoryTypeIdentifierSleepAnalysis")) {
    throw new Error("That file does not look like an Apple Health export");
  }
  const days = new Map<string, AppleHealthDay>();
  for (const match of xml.matchAll(RECORD)) {
    const row = attrs(match[1] ?? "");
    const date = dayOf(row.startDate);
    if (!date || (fromDate && date < fromDate)) continue;
    const type = row.type ?? "";
    if (type === "HKQuantityTypeIdentifierBodyMass") {
      const value = num(row.value);
      if (value == null) continue;
      const unit = row.unit === "kg" ? "kg" : "lb";
      const day = ensure(days, date);
      day.morningWeight = Math.round(value * 10) / 10;
      day.weightUnit = unit;
    } else if (type === "HKQuantityTypeIdentifierDietaryEnergyConsumed") {
      const value = num(row.value);
      if (value == null) continue;
      const day = ensure(days, date);
      day.calories = Math.round((day.calories ?? 0) + value);
    } else if (type === "HKQuantityTypeIdentifierStepCount") {
      const value = num(row.value);
      if (value == null) continue;
      const day = ensure(days, date);
      day.steps = Math.round((day.steps ?? 0) + value);
    } else if (type === "HKCategoryTypeIdentifierSleepAnalysis") {
      const asleep = (row.value ?? "").includes("Asleep");
      if (!asleep) continue;
      const minutes = minutesBetween(row.startDate, row.endDate);
      if (minutes == null) continue;
      const day = ensure(days, date);
      day.sleepMinutes = (day.sleepMinutes ?? 0) + minutes;
    }
  }
  const parsed = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!parsed.length) throw new Error("No recent weight, food, steps, or sleep found");
  return parsed;
}
