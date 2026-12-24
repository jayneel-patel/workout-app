import type { EquipmentOption, TrainingCategory } from "./types";

export type EquipmentCapability =
  | "barbell"
  | "dumbbell"
  | "cable"
  | "machines"
  | "smith"
  | "bodyweight"
  | "cardio";

export const TRAINING_CATEGORIES: {
  id: TrainingCategory;
  label: string;
  hint: string;
  options: { id: EquipmentOption; label: string; hint: string }[];
}[] = [
  {
    id: "cardio",
    label: "Cardio",
    hint: "Walking, biking, rowing, or similar",
    options: [
      { id: "treadmill", label: "Treadmill", hint: "Walking or running machine" },
      { id: "bike", label: "Exercise bike", hint: "Stationary bike" },
      { id: "elliptical", label: "Elliptical", hint: "Standing machine with moving handles and pedals" },
      { id: "rower", label: "Rowing machine", hint: "Seated machine you pull like a boat oar" },
      { id: "stair_climber", label: "Stair climber", hint: "Step or stair machine" },
    ],
  },
  {
    id: "freeweight",
    label: "Weights",
    hint: "Dumbbells, bars, and other weights you lift",
    options: [
      { id: "barbell", label: "Barbell", hint: "Long bar you can add weight plates to" },
      { id: "dumbbell", label: "Dumbbells", hint: "Handheld weights, usually used in pairs" },
      { id: "ez_bar", label: "Curved curl bar", hint: "Zigzag bar, often called an EZ bar" },
      { id: "kettlebell", label: "Kettlebell", hint: "Weight with a handle on top" },
    ],
  },
  {
    id: "machine",
    label: "Gym machines",
    hint: "Machines that guide the movement for you",
    options: [
      {
        id: "machines",
        label: "Workout machines",
        hint: "Common machines like chest press, leg curl, or pulldown",
      },
      { id: "cable", label: "Cable machines", hint: "Pulleys with handles or a bar" },
      { id: "smith", label: "Smith machine", hint: "A bar that moves up and down on rails" },
      {
        id: "plate_loaded",
        label: "Plate machines",
        hint: "Machines where you add the weight plates yourself",
      },
      { id: "leg_press", label: "Leg press", hint: "Seated machine where you push a platform with your legs" },
    ],
  },
  {
    id: "bodyweight",
    label: "Bodyweight",
    hint: "Exercises that use your own body",
    options: [
      {
        id: "bodyweight",
        label: "Bodyweight exercises",
        hint: "Push-ups, squats, lunges, and similar moves",
      },
      { id: "pullup_bar", label: "Pull-up bar", hint: "Bar for pull-ups or hanging" },
      { id: "dip_station", label: "Dip bars", hint: "Parallel bars for dips and similar pushes" },
    ],
  },
];

const KNOWN = new Set<string>([
  ...TRAINING_CATEGORIES.flatMap((category) => category.options.map((option) => option.id)),
  "home_minimal",
]);

const CAPABILITY: Record<EquipmentOption, EquipmentCapability[]> = {
  barbell: ["barbell"],
  dumbbell: ["dumbbell"],
  ez_bar: ["barbell"],
  kettlebell: ["dumbbell"],
  cable: ["cable"],
  machines: ["machines"],
  plate_loaded: ["machines"],
  smith: ["smith"],
  leg_press: ["machines"],
  bodyweight: ["bodyweight"],
  pullup_bar: ["bodyweight"],
  dip_station: ["bodyweight"],
  treadmill: ["cardio"],
  bike: ["cardio"],
  elliptical: ["cardio"],
  rower: ["cardio"],
  stair_climber: ["cardio"],
  home_minimal: ["dumbbell", "bodyweight"],
};

export function isEquipmentOption(value: string): value is EquipmentOption {
  return KNOWN.has(value);
}

export function equipmentCapabilities(equipment: EquipmentOption[]): Set<EquipmentCapability> {
  const out = new Set<EquipmentCapability>();
  for (const item of equipment) {
    for (const capability of CAPABILITY[item] ?? []) out.add(capability);
  }
  return out;
}

export function hasEquipmentCapability(
  equipment: EquipmentOption[],
  needs: EquipmentCapability[],
): boolean {
  if (!needs.length) return true;
  const have = equipmentCapabilities(equipment);
  return needs.some((need) => have.has(need));
}

export function categoryForEquipment(id: EquipmentOption): TrainingCategory | null {
  for (const category of TRAINING_CATEGORIES) {
    if (category.options.some((option) => option.id === id)) return category.id;
  }
  return id === "home_minimal" ? "freeweight" : null;
}

export const CARDIO_MOVES: { id: EquipmentOption; name: string }[] = [
  { id: "treadmill", name: "Treadmill" },
  { id: "bike", name: "Bike" },
  { id: "elliptical", name: "Elliptical" },
  { id: "rower", name: "Rower" },
  { id: "stair_climber", name: "Stair Climber" },
];
