import type { TemplateRow } from "../templates/templates";
import { collapseWeekdayKey, normalizeTitleKey } from "../sessions/titleKeys";
import { dominantWeekdayTitle } from "../sessions/suggestToday";

export type RotationMode = "weekday" | "sequence";

export interface WeekdayRule {
  weekday: number;
  label: string;
  templateId: string | null;
  count: number;
  total: number;
}

export interface FrequencyRules {
  mode: RotationMode;
  weekdays?: WeekdayRule[];
}

export interface InferredStep {
  templateId: string;
  templateName: string;
  weekday: number | null;
  label: string;
}

export interface InferredRotation {
  name: string;
  rules: FrequencyRules;
  steps: InferredStep[];
}

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Attach a plan only when the usual title is that plan, not a looser muscle overlap. */
export function strictTemplateForTitle(templates: TemplateRow[], title: string): TemplateRow | null {
  const wanted = title.trim().toLowerCase();
  const exactName = templates.find((t) => t.name.trim().toLowerCase() === wanted);
  if (exactName) return exactName;

  const key = normalizeTitleKey(title);
  const normalized = templates.filter((t) => normalizeTitleKey(t.name) === key);
  if (normalized.length === 1) return normalized[0]!;
  if (normalized.length > 1) return normalized[0]!;

  const collapsed = collapseWeekdayKey(title);
  const loose = templates.filter((t) => collapseWeekdayKey(t.name) === collapsed);
  if (!loose.length) return null;
  const titleTokens = new Set(normalizeTitleKey(title).split(", ").filter(Boolean));
  return [...loose].sort((a, b) => {
    const score = (name: string) =>
      normalizeTitleKey(name)
        .split(", ")
        .filter((token) => titleTokens.has(token)).length;
    return score(b.name) - score(a.name) || a.name.localeCompare(b.name);
  })[0]!;
}

function weekdayIsStrong(count: number, share: number): boolean {
  return count >= 3 || (count >= 2 && share >= 0.45);
}

/**
 * Build a weekday rotation when several days have a usual title.
 * Days without a matching plan stay in the week as labels.
 */
export function inferWeekdayRotation(
  templates: TemplateRow[],
  history: { title: string; performedOn: string; weekday: number }[],
): InferredRotation | null {
  if (!templates.length || history.length < 6) return null;

  const weekdays: WeekdayRule[] = [];
  for (const weekday of WEEK_ORDER) {
    const rows = history.filter((h) => h.weekday === weekday);
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.title, (counts.get(row.title) ?? 0) + 1);
    const dominant = dominantWeekdayTitle(
      [...counts.entries()].map(([title, count]) => ({ title, count })),
    );
    if (!dominant || !weekdayIsStrong(dominant.count, dominant.share)) continue;
    const match = strictTemplateForTitle(templates, dominant.title);
    weekdays.push({
      weekday,
      label: dominant.title,
      templateId: match?.id ?? null,
      count: dominant.count,
      total: dominant.total,
    });
  }

  const steps = weekdays
    .filter((day) => day.templateId)
    .map((day) => {
      const template = templates.find((t) => t.id === day.templateId)!;
      return {
        templateId: template.id,
        templateName: template.name,
        weekday: day.weekday,
        label: day.label,
      };
    });

  if (steps.length < 2) return null;

  return {
    name: "Weekly split",
    rules: { mode: "weekday", weekdays },
    steps,
  };
}

/** Fallback when weekday habits are thin: plans in most-recently-used order, then the rest. */
export function inferSequenceRotation(
  templates: TemplateRow[],
  recentTemplateIds: string[],
): InferredRotation | null {
  if (!templates.length) return null;
  const seen = new Set<string>();
  const ordered: TemplateRow[] = [];
  for (const id of recentTemplateIds) {
    const template = templates.find((t) => t.id === id);
    if (!template || seen.has(template.id)) continue;
    seen.add(template.id);
    ordered.push(template);
  }
  for (const template of templates) {
    if (seen.has(template.id)) continue;
    ordered.push(template);
  }
  return {
    name: "Training rotation",
    rules: { mode: "sequence" },
    steps: ordered.map((template) => ({
      templateId: template.id,
      templateName: template.name,
      weekday: null,
      label: template.name,
    })),
  };
}

export function nextPosition(current: number, stepCount: number): { position: number; wrapped: boolean } {
  if (stepCount < 1) return { position: 1, wrapped: false };
  if (current >= stepCount) return { position: 1, wrapped: true };
  return { position: current + 1, wrapped: false };
}
