import { ANALYTICS_FLOOR_DATE, clampToAnalyticsFloor } from "./floor";
import { todayIso } from "../workouts/paths";

export interface DateRange {
  /** Always >= ANALYTICS_FLOOR_DATE for charting */
  from: string;
  to: string;
  /** Preset label when applied */
  preset: "since_2025" | "90d" | "180d" | "365d" | "custom";
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function addDays(iso: string, delta: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function parseDateRange(input: {
  from?: string;
  to?: string;
  range?: string;
}): DateRange {
  const to = clampToAnalyticsFloor(input.to && ISO.test(input.to) ? input.to : todayIso());
  // Legacy "all" → since 2025
  const rawPreset = input.range === "all" || !input.range ? "since_2025" : input.range;
  const preset = rawPreset as DateRange["preset"];

  if (input.from && ISO.test(input.from)) {
    return {
      from: clampToAnalyticsFloor(input.from),
      to,
      preset: preset === "since_2025" ? "custom" : preset,
    };
  }

  if (preset === "90d") return { from: clampToAnalyticsFloor(addDays(to, -90)), to, preset: "90d" };
  if (preset === "180d") return { from: clampToAnalyticsFloor(addDays(to, -180)), to, preset: "180d" };
  if (preset === "365d") return { from: clampToAnalyticsFloor(addDays(to, -365)), to, preset: "365d" };
  return { from: ANALYTICS_FLOOR_DATE, to, preset: "since_2025" };
}

export function rangeQuery(range: DateRange): string {
  const qs = new URLSearchParams();
  if (range.preset !== "since_2025" && range.preset !== "custom") qs.set("range", range.preset);
  if (range.preset === "custom") qs.set("from", range.from);
  if (range.to !== todayIso()) qs.set("to", range.to);
  const s = qs.toString();
  return s ? `?${s}` : "";
}

export { ANALYTICS_FLOOR_DATE };
