export const SKIP_REASONS = [
  { id: "machine_taken", label: "Machine / station taken" },
  { id: "equipment_missing", label: "Equipment missing / broken" },
  { id: "pain", label: "Pain / injury" },
  { id: "energy", label: "Not feeling it" },
  { id: "time", label: "Short on time" },
  { id: "swap", label: "Want a different move" },
  { id: "other", label: "Other" },
] as const;

export type SkipReasonId = (typeof SKIP_REASONS)[number]["id"];
