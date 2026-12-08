/**
 * Estimated 1RM helpers. Always labelled estimates — never stored as observed facts.
 * Epley: weight * (1 + reps/30). Useful for reps 1–12; still computed outside that with a flag.
 */
export function epleyE1rm(weight: number, reps: number): number | null {
  if (!(weight > 0) || !(reps > 0)) return null;
  if (reps === 1) return round1(weight);
  return round1(weight * (1 + reps / 30));
}

export function e1rmConfidence(reps: number): "high" | "medium" | "low" {
  if (reps >= 1 && reps <= 10) return "high";
  if (reps <= 15) return "medium";
  return "low";
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
