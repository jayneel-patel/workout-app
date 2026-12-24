import type pg from "pg";
import { ensureExercise } from "../catalog/ensureExercise";
import {
  CARDIO_MOVES,
  equipmentCapabilities,
  hasEquipmentCapability,
} from "../onboarding/equipment";
import { trainingRepGoal } from "../nutrition/outlook";
import type { EquipmentOption, OnboardingAnswers, TitleStylePref } from "../onboarding/types";
import { createTemplate, listTemplates, type CreateTemplateInput } from "./templates";

type DayPlan = {
  pplName: string;
  muscleName: string;
  muscleGroups: string[];
  moves: { name: string; needs: EquipmentOption[]; sets: number; repsMin: number; repsMax: number }[];
};

const DAYS: DayPlan[] = [
  {
    pplName: "Push",
    muscleName: "Chest, Triceps",
    muscleGroups: ["chest", "triceps", "front_delts"],
    moves: [
      { name: "Bench Press", needs: ["barbell", "dumbbell", "smith", "machines"], sets: 3, repsMin: 6, repsMax: 10 },
      { name: "Shoulder Press", needs: ["dumbbell", "barbell", "machines"], sets: 3, repsMin: 8, repsMax: 12 },
      { name: "Chest Fly", needs: ["dumbbell", "cable", "machines"], sets: 3, repsMin: 10, repsMax: 15 },
      { name: "Tricep Pushdown", needs: ["cable", "machines", "dumbbell"], sets: 3, repsMin: 10, repsMax: 15 },
      { name: "Lateral Raise", needs: ["dumbbell", "cable"], sets: 3, repsMin: 12, repsMax: 15 },
    ],
  },
  {
    pplName: "Pull",
    muscleName: "Biceps, Back",
    muscleGroups: ["lats", "upper_back", "biceps"],
    moves: [
      { name: "Lat Pulldown", needs: ["cable", "machines", "bodyweight"], sets: 3, repsMin: 8, repsMax: 12 },
      { name: "Row", needs: ["cable", "dumbbell", "barbell", "machines"], sets: 3, repsMin: 8, repsMax: 12 },
      { name: "Rear Delt Fly", needs: ["dumbbell", "cable", "machines"], sets: 3, repsMin: 12, repsMax: 15 },
      { name: "Curl", needs: ["dumbbell", "barbell", "cable"], sets: 3, repsMin: 8, repsMax: 12 },
      { name: "Shrug", needs: ["dumbbell", "barbell", "machines"], sets: 3, repsMin: 10, repsMax: 15 },
    ],
  },
  {
    pplName: "Legs",
    muscleName: "Legs",
    muscleGroups: ["quads", "hamstrings", "glutes"],
    moves: [
      { name: "Squat", needs: ["barbell", "smith", "machines"], sets: 3, repsMin: 6, repsMax: 10 },
      { name: "Romanian Deadlift", needs: ["barbell", "dumbbell"], sets: 3, repsMin: 8, repsMax: 12 },
      { name: "Leg Press", needs: ["machines"], sets: 3, repsMin: 10, repsMax: 15 },
      { name: "Leg Curl", needs: ["machines"], sets: 3, repsMin: 10, repsMax: 15 },
      { name: "Calf Raise", needs: ["machines", "dumbbell", "smith", "bodyweight"], sets: 3, repsMin: 12, repsMax: 20 },
    ],
  },
];

function equipmentOk(have: Set<EquipmentOption>, needs: EquipmentOption[]): boolean {
  return hasEquipmentCapability(
    [...have],
    needs.filter(
      (need): need is "barbell" | "dumbbell" | "cable" | "machines" | "smith" | "bodyweight" =>
        need === "barbell" ||
        need === "dumbbell" ||
        need === "cable" ||
        need === "machines" ||
        need === "smith" ||
        need === "bodyweight",
    ),
  );
}

export interface SeedBeginnerResult {
  created: { id: string; name: string; exerciseCount: number }[];
  skipped: boolean;
  reason?: string;
}

/**
 * Create starter Push/Pull/Legs (or muscle-list titled) templates for a new profile.
 * No-op if the user already has templates.
 */
export async function seedBeginnerTemplates(
  client: pg.PoolClient,
  userId: string,
  answers: Pick<OnboardingAnswers, "equipment" | "sessionTitleStyle" | "goal">,
): Promise<SeedBeginnerResult> {
  const existing = await listTemplates(client, userId);
  if (existing.length > 0) {
    return { created: [], skipped: true, reason: "templates_already_exist" };
  }

  const have = new Set(answers.equipment);
  const capabilities = equipmentCapabilities(answers.equipment);
  const lifts = ["barbell", "dumbbell", "cable", "machines", "smith", "bodyweight"].some((item) =>
    capabilities.has(item as "barbell" | "dumbbell" | "cable" | "machines" | "smith" | "bodyweight"),
  );
  const style: TitleStylePref = answers.sessionTitleStyle;
  const repGoal = trainingRepGoal(answers.goal);
  const repsBump = repGoal === "strength" ? -2 : repGoal === "fat_loss" ? 2 : 0;
  const created: SeedBeginnerResult["created"] = [];

  for (const day of lifts ? DAYS : []) {
    const picked = day.moves.filter((m) => equipmentOk(have, m.needs)).slice(0, 5);
    if (picked.length < 3 && capabilities.has("bodyweight")) {
      for (const m of day.moves) {
        if (picked.find((p) => p.name === m.name)) continue;
        if (m.needs.includes("bodyweight")) picked.push(m);
        if (picked.length >= 3) break;
      }
    }
    if (picked.length < 2) continue;

    const exercises: CreateTemplateInput["exercises"] = [];
    for (const m of picked) {
      const ex = await ensureExercise(client, userId, m.name);
      exercises.push({
        exerciseId: ex.id,
        defaultSets: m.sets,
        targetRepsMin: Math.max(3, m.repsMin + repsBump),
        targetRepsMax: Math.max(5, m.repsMax + repsBump),
      });
    }

    const name = style === "muscle_list" ? day.muscleName : day.pplName;
    const detail = await createTemplate(client, userId, {
      name,
      muscleGroups: day.muscleGroups,
      notes: "Starter template from onboarding",
      exercises,
    });
    created.push({ id: detail.id, name: detail.name, exerciseCount: detail.exerciseCount });
  }

  const cardioMoves = CARDIO_MOVES.filter((move) => have.has(move.id));
  if (cardioMoves.length) {
    const exercises: CreateTemplateInput["exercises"] = [];
    for (const move of cardioMoves) {
      const ex = await ensureExercise(client, userId, move.name);
      exercises.push({
        exerciseId: ex.id,
        defaultSets: 1,
        targetRepsMin: 15,
        targetRepsMax: 30,
      });
    }
    const detail = await createTemplate(client, userId, {
      name: "Cardio",
      muscleGroups: [],
      notes: "Starter cardio from onboarding",
      exercises,
    });
    created.push({ id: detail.id, name: detail.name, exerciseCount: detail.exerciseCount });
  }

  return { created, skipped: false };
}
