import { ANALYTICS_FLOOR_DATE, ANALYTICS_HISTORY_OPEN } from "./floor";
import { todayIso } from "../workouts/paths";

export interface DateRange {
  from: string;
  to: string;
  /** Preset label when applied */
  preset: "since_2025" | "all" | "90d" | "180d" | "365d" | "custom";
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function normalizeTo(input?: string): string {
  return input && ISO.test(input) ? input : todayIso();
}

/**
 * Parse analytics range from URL params.
 * Default: since 2025. Opt-in to earlier history via `range=all` or a custom `from` before the floor.
 */
export function parseDateRange(input: {
  from?: string;
  to?: string;
  range?: string;
  /** Owner history floor. Pass null for accounts that should see their own full history. */
  floor?: string | null;
}): DateRange {
  const to = normalizeTo(input.to);
  const floor = input.floor === undefined ? ANALYTICS_FLOOR_DATE : input.floor;
  const defaultPreset = floor ? "since_2025" : "all";
  const rawPreset = !input.range || input.range === "since_2025" ? defaultPreset : input.range;

  if (input.from && ISO.test(input.from)) {
    return {
      from: input.from,
      to,
      preset: rawPreset === "all" || rawPreset === "since_2025" ? "custom" : (rawPreset as DateRange["preset"]),
    };
  }

  if (rawPreset === "all" || !floor) {
    if (rawPreset === "90d") return { from: addDays(to, -90), to, preset: "90d" };
    if (rawPreset === "180d") return { from: addDays(to, -180), to, preset: "180d" };
    if (rawPreset === "365d") return { from: addDays(to, -365), to, preset: "365d" };
    return { from: ANALYTICS_HISTORY_OPEN, to, preset: "all" };
  }
  if (rawPreset === "90d") return { from: addDays(to, -90), to, preset: "90d" };
  if (rawPreset === "180d") return { from: addDays(to, -180), to, preset: "180d" };
  if (rawPreset === "365d") return { from: addDays(to, -365), to, preset: "365d" };
  return { from: floor, to, preset: "since_2025" };
}

export function rangeQuery(range: DateRange): string {
  const qs = new URLSearchParams();
  if (range.preset === "all") qs.set("range", "all");
  else if (range.preset !== "since_2025" && range.preset !== "custom") qs.set("range", range.preset);
  if (range.preset === "custom") qs.set("from", range.from);
  if (range.to !== todayIso()) qs.set("to", range.to);
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export { ANALYTICS_FLOOR_DATE, ANALYTICS_HISTORY_OPEN };
