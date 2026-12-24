export type ExperienceLevel = "beginner" | "novice" | "intermediate" | "advanced";
export type Sex = "female" | "male" | "unspecified";
export type TrainingGoal = "weight_loss" | "fat_loss" | "muscle" | "health" | "cut_then_build";
export type TitleStylePref = "muscle_list" | "ppl";

export type EquipmentOption =
  | "barbell"
  | "dumbbell"
  | "ez_bar"
  | "kettlebell"
  | "cable"
  | "machines"
  | "plate_loaded"
  | "smith"
  | "leg_press"
  | "bodyweight"
  | "pullup_bar"
  | "dip_station"
  | "treadmill"
  | "bike"
  | "elliptical"
  | "rower"
  | "stair_climber"
  | "home_minimal";

export type TrainingCategory = "cardio" | "freeweight" | "machine" | "bodyweight";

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
  intensity?: "easy" | "steady" | "faster";
  cutWeight?: number | null;
  bulkWeight?: number | null;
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
