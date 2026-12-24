import { addDaysIso } from "../workouts/paths";

export function estimateLiftGoalDate(input: {
  today: string;
  current: number | null;
  target: number;
  points: { date: string; value: number }[];
  foodPhase: "cut" | "maintain" | "gain" | null;
  increment: number | null;
}): { date: string | null; note: string } {
  if (input.current != null && input.current >= input.target) {
    return { date: input.today, note: "This goal is already hit." };
  }

  const points = [...input.points].sort((a, b) => a.date.localeCompare(b.date));
  const current = input.current ?? points[points.length - 1]?.value ?? null;
  if (current == null) {
    return { date: null, note: "A date needs at least one logged set for this setup." };
  }

  let weeklyGain: number | null = null;
  if (points.length >= 2) {
    const first = points[0]!;
    const last = points[points.length - 1]!;
    const days = (Date.parse(`${last.date}T12:00:00Z`) - Date.parse(`${first.date}T12:00:00Z`)) / 86400000;
    if (days >= 7) weeklyGain = ((last.value - first.value) / days) * 7;
  }

  const pace = foodPace(input.foodPhase);
  if (weeklyGain == null || weeklyGain <= 0.05) {
    const step = input.increment && input.increment > 0 ? input.increment : 2.5;
    weeklyGain = step * pace;
  } else {
    weeklyGain *= pace;
  }

  if (!(weeklyGain > 0.05)) {
    return { date: null, note: "Recent sets are not climbing yet, so there is no date to aim for." };
  }

  const weeks = (input.target - current) / weeklyGain;
  const days = Math.max(7, Math.round(weeks * 7));
  return {
    date: addDaysIso(input.today, days),
    note: "Estimated from recent sets and the current food goal.",
  };
}

function foodPace(phase: "cut" | "maintain" | "gain" | null): number {
  if (phase === "gain") return 1;
  if (phase === "cut") return 0.45;
  return 0.75;
}
