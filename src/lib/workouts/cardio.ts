export type CardioBout = {
  activity: string;
  durationMinutes: number | null;
  distanceMiles: number | null;
  inclineSetting: number | null;
  speedSetting: number | null;
  speedUnit: string | null;
};

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value);
}

export function formatCardioBout(bout: CardioBout): string {
  const bits = [bout.activity];
  if (bout.durationMinutes != null) bits.push(`${trimNumber(bout.durationMinutes)} min`);
  if (bout.distanceMiles != null) bits.push(`${trimNumber(bout.distanceMiles)} mi`);
  if (bout.inclineSetting != null) bits.push(`incline ${trimNumber(bout.inclineSetting)}`);
  if (bout.speedSetting != null) {
    const unit = bout.speedUnit === "kmh" ? "km/h" : bout.speedUnit === "mph" || bout.speedUnit === "mph_assumed" ? "mph" : "";
    bits.push(`${trimNumber(bout.speedSetting)}${unit ? ` ${unit}` : ""}`);
  }
  return bits.join(" · ");
}

export function formatCardioSummary(bouts: CardioBout[]): string | null {
  if (!bouts.length) return null;
  return bouts.map(formatCardioBout).join(" · ");
}
