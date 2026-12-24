import { trainingRepGoal } from "../nutrition/outlook";
import { hasEquipmentCapability } from "./equipment";
import type { ExperienceLevel, OnboardingAnswers, Sex, StartingLoad } from "./types";

/**
 * Conservative first-session loads for people with no history.
 * Scaled from body mass × experience × sex — labelled estimates, not prescriptions.
 */

type Family = {
  family: string;
  label: string;
  /** Fraction of bodyweight for an intermediate male baseline at ~8–10 reps. */
  bwFrac: number;
  /** Prefer these implements; skipped if equipment doesn't match. */
  needs?: Array<"barbell" | "dumbbell" | "cable" | "machines" | "smith" | "bodyweight">;
  bodyweightOnly?: boolean;
};

const FAMILIES: Family[] = [
  { family: "squat", label: "Squat or leg press", bwFrac: 0.75, needs: ["barbell", "machines", "smith"] },
  { family: "hinge", label: "Hip hinge, like a deadlift", bwFrac: 0.55, needs: ["barbell", "dumbbell"] },
  { family: "bench_press", label: "Chest press", bwFrac: 0.55, needs: ["barbell", "dumbbell", "smith"] },
  { family: "overhead_press", label: "Shoulder press", bwFrac: 0.35, needs: ["barbell", "dumbbell", "machines"] },
  { family: "row", label: "Rowing pull", bwFrac: 0.5, needs: ["barbell", "dumbbell", "cable", "machines"] },
  { family: "pulldown", label: "Pull-down or pull-up", bwFrac: 0.45, needs: ["cable", "machines", "bodyweight"] },
  { family: "chest_fly", label: "Chest fly", bwFrac: 0.2, needs: ["dumbbell", "cable", "machines"] },
  { family: "curl", label: "Arm curl", bwFrac: 0.18, needs: ["dumbbell", "barbell", "cable"] },
  { family: "tricep", label: "Triceps press", bwFrac: 0.2, needs: ["cable", "dumbbell", "machines"] },
  { family: "lateral_raise", label: "Side raise", bwFrac: 0.08, needs: ["dumbbell", "cable"] },
  { family: "shrug", label: "Shoulder shrug", bwFrac: 0.45, needs: ["dumbbell", "barbell", "machines"] },
  { family: "core", label: "Core exercise", bwFrac: 0.15, needs: ["cable", "machines", "bodyweight"] },
];

const EXP_MULT: Record<ExperienceLevel, number> = {
  beginner: 0.45,
  novice: 0.65,
  intermediate: 1,
  advanced: 1.25,
};

const SEX_MULT: Record<Sex, number> = {
  female: 0.7,
  male: 1,
  unspecified: 0.85,
};

const GOAL_REP: Record<"strength" | "hypertrophy" | "general" | "fat_loss", number> = {
  strength: 6,
  hypertrophy: 10,
  general: 8,
  fat_loss: 12,
};

function roundLoad(weight: number, unit: "lb" | "kg"): number {
  if (unit === "kg") return Math.max(2.5, Math.round(weight * 2) / 2);
  // Prefer 5 lb jumps for beginners; 2.5 when small
  if (weight < 30) return Math.max(5, Math.round(weight / 2.5) * 2.5);
  return Math.max(10, Math.round(weight / 5) * 5);
}

function hasEquipment(answers: OnboardingAnswers, needs?: Family["needs"]): boolean {
  if (!needs?.length) return true;
  return hasEquipmentCapability(answers.equipment, needs);
}

export function estimateStartingLoads(answers: OnboardingAnswers): StartingLoad[] {
  const unit = answers.bodyWeightUnit;
  const bwKg = unit === "kg" ? answers.bodyWeight : answers.bodyWeight / 2.20462262;
  const bwInUnit = unit === "kg" ? bwKg : bwKg * 2.20462262;
  const mult = EXP_MULT[answers.experience] * SEX_MULT[answers.sex];
  const reps = GOAL_REP[trainingRepGoal(answers.goal)];

  const out: StartingLoad[] = [];
  for (const fam of FAMILIES) {
    if (!hasEquipment(answers, fam.needs)) continue;
    if (fam.bodyweightOnly) {
      out.push({
        family: fam.family,
        weight: 0,
        reps,
        weightUnit: unit,
        label: `${fam.label} · bodyweight × ${reps}`,
      });
      continue;
    }
    const raw = bwInUnit * fam.bwFrac * mult;
    const weight = roundLoad(raw, unit);
    out.push({
      family: fam.family,
      weight,
      reps,
      weightUnit: unit,
      label: `${fam.label} · ~${weight}${unit} × ${reps}`,
    });
  }
  return out;
}

/** Map an exercise canonical name → starting-load family. */
export function familyForExerciseName(name: string): string | null {
  const n = name.toLowerCase();
  if (/\bsquat\b|\bleg\s*press\b|\blunge\b|\bleg\s*extension\b/.test(n)) return "squat";
  if (/\brdl\b|\bdeadlift\b|\bhinge\b|\bback\s*extension\b|\bhip\s*thrust\b/.test(n)) return "hinge";
  if (/\bbench\b|\bchest\s*press\b|\bpush[\s-]?up\b|\bsqueeze\s*press\b/.test(n)) return "bench_press";
  if (/\bshoulder\s*press\b|\bohp\b|\barnold\b|\boverhead\s*press\b/.test(n)) return "overhead_press";
  if (/\brow\b/.test(n)) return "row";
  if (/\bpulldown\b|\bpull[\s-]?up\b|\bchin[\s-]?up\b/.test(n)) return "pulldown";
  if (/\bfly\b|\bpec\b/.test(n)) return "chest_fly";
  if (/\bleg\s*curl|\bhamstring/.test(n)) return "hinge";
  if (/\bcurl\b|\bhammer\b|\bpreacher|\bbayesian/.test(n)) return "curl";
  if (/\btricep|\bpushdown|\bskull|\bdips?\b|\boverhead.*extension/.test(n)) return "tricep";
  if (/\blateral\s*raise|\bside\s*raise/.test(n)) return "lateral_raise";
  if (/\bshrug\b/.test(n)) return "shrug";
  if (/\bab\b|\bcrunch|\bplank|\boblique|\bcore\b/.test(n)) return "core";
  return null;
}

export function lookupStartingLoad(
  loads: StartingLoad[],
  exerciseName: string,
): StartingLoad | null {
  const family = familyForExerciseName(exerciseName);
  if (!family) return null;
  return loads.find((l) => l.family === family) ?? null;
}
