export type ExperienceLevel = "beginner" | "novice" | "intermediate" | "advanced";
export type Sex = "female" | "male" | "unspecified";
export type TrainingGoal = "strength" | "hypertrophy" | "general" | "fat_loss";
export type TitleStylePref = "muscle_list" | "ppl";

export type EquipmentOption =
  | "barbell"
  | "dumbbell"
  | "cable"
  | "machines"
  | "smith"
  | "bodyweight"
  | "home_minimal";

export interface OnboardingAnswers {
  displayName?: string;
  experience: ExperienceLevel;
  sex: Sex;
  /** Body mass in the unit they entered; converted on save. */
  bodyWeight: number;
  bodyWeightUnit: "lb" | "kg";
  heightCm?: number | null;
  /** Age years — optional, softens estimates for teens/masters later. */
  ageYears?: number | null;
  equipment: EquipmentOption[];
  goal: TrainingGoal;
  daysPerWeek: number;
  sessionTitleStyle: TitleStylePref;
}

export interface StartingLoad {
  /** Movement family key, e.g. bench_press, squat, curl */
  family: string;
  weight: number;
  reps: number;
  weightUnit: "lb" | "kg";
  label: string;
}

export interface OnboardingProfileStored {
  answers: OnboardingAnswers;
  startingLoads: StartingLoad[];
  completedAt: string;
}
