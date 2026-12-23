export interface MfpDay {
  date: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === "," && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function headerIndex(headers: string[], names: string[]): number {
  return headers.findIndex((header) => names.includes(header));
}

function parseNumber(value: string | undefined): number | null {
  if (value == null || value === "") return null;
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function normalizeDate(value: string): string | null {
  const iso = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const us = iso.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!us) return null;
  return `${us[3]}-${us[1]!.padStart(2, "0")}-${us[2]!.padStart(2, "0")}`;
}

/** Parse a MyFitnessPal nutrition CSV. Meal rows on the same date are summed. Blank cells stay null. */
export function parseMyFitnessPalCsv(text: string): MfpDay[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error("That file has no nutrition rows");
  const headers = splitCsvLine(lines[0]!).map((header) => header.toLowerCase());
  const dateIdx = headerIndex(headers, ["date"]);
  const caloriesIdx = headerIndex(headers, ["calories", "energy (kcal)"]);
  const proteinIdx = headerIndex(headers, ["protein (g)", "protein"]);
  const carbsIdx = headerIndex(headers, ["carbohydrates (g)", "carbs (g)", "carbohydrates"]);
  const fatIdx = headerIndex(headers, ["fat (g)", "fat"]);
  if (dateIdx < 0 || caloriesIdx < 0) throw new Error("Need Date and Calories columns");

  const byDate = new Map<string, MfpDay>();
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const date = normalizeDate(cells[dateIdx] ?? "");
    if (!date) continue;
    const next: MfpDay = {
      date,
      calories: parseNumber(cells[caloriesIdx]),
      proteinG: proteinIdx >= 0 ? parseNumber(cells[proteinIdx]) : null,
      carbsG: carbsIdx >= 0 ? parseNumber(cells[carbsIdx]) : null,
      fatG: fatIdx >= 0 ? parseNumber(cells[fatIdx]) : null,
    };
    const prev = byDate.get(date);
    if (!prev) {
      byDate.set(date, next);
      continue;
    }
    byDate.set(date, {
      date,
      calories: add(prev.calories, next.calories),
      proteinG: add(prev.proteinG, next.proteinG),
      carbsG: add(prev.carbsG, next.carbsG),
      fatG: add(prev.fatG, next.fatG),
    });
  }
  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) throw new Error("No dated rows found");
  return days;
}

function add(a: number | null, b: number | null): number | null {
  if (a == null) return b;
  if (b == null) return a;
  return Math.round((a + b) * 10) / 10;
}
