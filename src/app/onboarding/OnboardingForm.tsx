"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { TRAINING_CATEGORIES, categoryForEquipment, equipmentCapabilities } from "@/lib/onboarding/equipment";
import type {
  EquipmentOption,
  ExperienceLevel,
  OnboardingAnswers,
  Sex,
  StartingLoad,
  TrainingCategory,
  TrainingGoal,
} from "@/lib/onboarding/types";
import {
  FOOD_GOALS,
  GOAL_INTENSITIES,
  goalNeedsBulkWeight,
  goalNeedsCutWeight,
  goalNeedsIntensity,
  type GoalIntensity,
} from "@/lib/nutrition/plan";
import { foodGoalFromTraining } from "@/lib/nutrition/outlook";
import { feetInchesFromCm, heightCmFromFeet } from "@/lib/nutrition/setup";

const EXPERIENCE: { id: ExperienceLevel; label: string; hint: string }[] = [
  { id: "beginner", label: "Beginner", hint: "Just starting, or coming back after a long break" },
  { id: "novice", label: "Getting comfortable", hint: "A few months of regular workouts" },
  { id: "intermediate", label: "Regular", hint: "About a year or more of steady training" },
  { id: "advanced", label: "Experienced", hint: "Several years of consistent training" },
];

const STEPS = ["About you", "Basics", "Training", "Goals", "Suggestions"];

export function OnboardingForm({
  initial,
}: {
  initial?: Partial<OnboardingAnswers> | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<StartingLoad[] | null>(null);

  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [experience, setExperience] = useState<ExperienceLevel>(initial?.experience ?? "beginner");
  const [sex, setSex] = useState<Sex>(initial?.sex ?? "unspecified");
  const [bodyWeight, setBodyWeight] = useState(String(initial?.bodyWeight ?? ""));
  const [bodyWeightUnit, setBodyWeightUnit] = useState<"lb" | "kg">(initial?.bodyWeightUnit ?? "lb");
  const initialHeight = initial?.heightCm != null ? feetInchesFromCm(initial.heightCm) : null;
  const [heightFeet, setHeightFeet] = useState(initialHeight ? String(initialHeight.feet) : "");
  const [heightInches, setHeightInches] = useState(initialHeight ? String(initialHeight.inches) : "");
  const [ageYears, setAgeYears] = useState(initial?.ageYears != null ? String(initial.ageYears) : "");
  const [equipment, setEquipment] = useState<EquipmentOption[]>(initial?.equipment?.length ? initial.equipment : []);
  const [openCategory, setOpenCategory] = useState<TrainingCategory | null>(() => {
    for (const item of initial?.equipment ?? []) {
      const category = categoryForEquipment(item);
      if (category) return category;
    }
    return null;
  });
  const [noteByCategory, setNoteByCategory] = useState<Partial<Record<TrainingCategory, string>>>({});
  const [goal, setGoal] = useState<TrainingGoal>(foodGoalFromTraining(initial?.goal ?? "health"));
  const [intensity, setIntensity] = useState<GoalIntensity>(initial?.intensity ?? "steady");
  const [cutWeight, setCutWeight] = useState(initial?.cutWeight != null ? String(initial.cutWeight) : "");
  const [bulkWeight, setBulkWeight] = useState(initial?.bulkWeight != null ? String(initial.bulkWeight) : "");
  const [daysPerWeek, setDaysPerWeek] = useState(String(initial?.daysPerWeek ?? 4));
  const [sessionTitleStyle, setSessionTitleStyle] = useState<"ppl" | "muscle_list">(
    initial?.sessionTitleStyle ?? "muscle_list",
  );

  const selectedCapabilities = equipmentCapabilities(equipment);
  const cardioOnly = selectedCapabilities.size === 1 && selectedCapabilities.has("cardio");
  const heightCm = heightFromFeetInches(heightFeet, heightInches);
  const age = Number(ageYears);
  const basicsReady =
    Number(bodyWeight) > 0 &&
    heightCm != null &&
    heightCm >= 120 &&
    heightCm <= 230 &&
    age >= 14 &&
    age <= 90;
  const needsCut = goalNeedsCutWeight(goal);
  const needsBulk = goalNeedsBulkWeight(goal);
  const needsIntensity = goalNeedsIntensity(goal);
  const goalWeightReady =
    (!needsCut || Number(cutWeight) > 0) &&
    (!needsBulk || Number(bulkWeight) > 0) &&
    (goal !== "cut_then_build" || Number(bulkWeight) > Number(cutWeight));
  const selectedLabels = TRAINING_CATEGORIES.flatMap((category) =>
    category.options.filter((option) => equipment.includes(option.id)).map((option) => option.label),
  );
  if (equipment.includes("home_minimal")) selectedLabels.push("Home basics");

  const answers: OnboardingAnswers = useMemo(
    () => ({
      displayName: displayName.trim() || undefined,
      experience,
      sex,
      bodyWeight: Number(bodyWeight) || 0,
      bodyWeightUnit,
      heightCm: heightFromFeetInches(heightFeet, heightInches),
      ageYears: ageYears ? Number(ageYears) : null,
      equipment,
      goal,
      intensity: needsIntensity ? intensity : "steady",
      cutWeight: needsCut && Number(cutWeight) > 0 ? Number(cutWeight) : null,
      bulkWeight: needsBulk && Number(bulkWeight) > 0 ? Number(bulkWeight) : null,
      daysPerWeek: Number(daysPerWeek) || 3,
      sessionTitleStyle,
    }),
    [
      displayName,
      experience,
      sex,
      bodyWeight,
      bodyWeightUnit,
      heightFeet,
      heightInches,
      ageYears,
      equipment,
      goal,
      intensity,
      cutWeight,
      bulkWeight,
      needsCut,
      needsBulk,
      needsIntensity,
      daysPerWeek,
      sessionTitleStyle,
    ],
  );

  function heightFromFeetInches(feetRaw: string, inchesRaw: string): number | null {
    if (!feetRaw.trim() && !inchesRaw.trim()) return null;
    if (!feetRaw.trim()) return null;
    const feet = Number(feetRaw);
    const inches = inchesRaw.trim() ? Number(inchesRaw) : 0;
    if (!Number.isFinite(feet) || feet < 0 || !Number.isFinite(inches) || inches < 0) return null;
    return heightCmFromFeet(feet, inches);
  }

  function toggleEquipment(id: EquipmentOption, category: TrainingCategory, hint: string) {
    setEquipment((prev) => {
      const selected = prev.includes(id);
      setNoteByCategory((notes) => ({ ...notes, [category]: selected ? "" : hint }));
      return selected ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }

  function toggleCategory(id: TrainingCategory) {
    setOpenCategory((prev) => (prev === id ? null : id));
  }

  function runPreview() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...answers, preview: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn’t estimate loads");
        return;
      }
      setPreview(data.startingLoads ?? []);
      setStep(4);
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(answers),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save");
        return;
      }
      const seeded = data.templates?.created?.length ?? 0;
      router.push(seeded ? `/templates?seeded=${seeded}` : "/templates");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex h-1.5 overflow-hidden rounded-full bg-[var(--line)]">
          <div
            className="rounded-full bg-[var(--accent)] transition-all"
            style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
          />
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          Step {step + 1} of {STEPS.length} · {STEPS[step]}
        </p>
      </div>

      {step === 0 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            How much have you worked out before?
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            A rough answer is enough. This only helps pick a comfortable starting point.
          </p>
          <label className="block space-y-1.5 text-sm">
            <span className="text-[var(--ink-muted)]">Name (optional)</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="block w-full min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              placeholder="What should we call you?"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXPERIENCE.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setExperience(e.id)}
                className={`min-h-[64px] rounded-xl border px-4 py-3 text-left text-sm transition ${
                  experience === e.id
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                    : "border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                <span className="font-medium text-[var(--ink)]">{e.label}</span>
                <span className="mt-1 block text-xs opacity-80">{e.hint}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["unspecified", "Prefer not to say"],
                ["female", "Female"],
                ["male", "Male"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSex(id)}
                className={`min-h-[44px] rounded-xl px-4 text-sm font-medium ${
                  sex === id
                    ? "bg-[var(--accent-deep)] text-[var(--on-accent)]"
                    : "border border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {step === 1 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            A few body basics
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            Height, age, and weight set starting weights and the food plan.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--ink-muted)]">Body weight</span>
              <input
                type="number"
                inputMode="decimal"
                min={1}
                step="any"
                required
                value={bodyWeight}
                onChange={(e) => setBodyWeight(e.target.value)}
                className="block w-28 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
            <div className="flex gap-1 pb-0.5">
              {(["lb", "kg"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setBodyWeightUnit(u)}
                  className={`min-h-[48px] rounded-xl px-4 text-sm font-medium ${
                    bodyWeightUnit === u
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "border border-[var(--line)] text-[var(--ink-muted)]"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--ink-muted)]">Height, feet</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                value={heightFeet}
                onChange={(e) => setHeightFeet(e.target.value)}
                className="block w-24 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--ink-muted)]">Height, inches</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={heightInches}
                onChange={(e) => setHeightInches(e.target.value)}
                className="block w-24 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--ink-muted)]">Age</span>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={ageYears}
                onChange={(e) => setAgeYears(e.target.value)}
                className="block w-24 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            How do you train?
          </h2>
          {selectedLabels.length ? (
            <p className="text-sm text-[var(--ink)]">Selected: {selectedLabels.join(", ")}</p>
          ) : null}
          <div className="space-y-2">
            {TRAINING_CATEGORIES.map((category) => {
              const open = openCategory === category.id;
              const selectedCount = category.options.filter((option) => equipment.includes(option.id)).length;
              return (
                <div key={category.id} className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)]">
                  <button
                    type="button"
                    onClick={() => toggleCategory(category.id)}
                    className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
                  >
                    <span>
                      <span className="block font-medium text-[var(--ink)]">{category.label}</span>
                      <span className="mt-0.5 block text-xs text-[var(--ink-muted)]">{category.hint}</span>
                    </span>
                    <span className="text-xs text-[var(--ink-muted)]">
                      {selectedCount ? `${selectedCount} selected` : open ? "Hide" : "Choose"}
                    </span>
                  </button>
                  {open ? (
                    <div className="flex flex-wrap gap-2 border-t border-[var(--line)] px-3 py-3">
                      {category.options.map((option) => {
                        const selected = equipment.includes(option.id);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            title={option.hint}
                            onClick={() => toggleEquipment(option.id, category.id, option.hint)}
                            className={`min-h-[44px] rounded-xl px-3 text-sm ${
                              selected
                                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                : "border border-[var(--line)] text-[var(--ink-muted)]"
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                      {category.id === "freeweight" && equipment.includes("home_minimal") ? (
                        <button
                          type="button"
                          onClick={() =>
                            toggleEquipment(
                              "home_minimal",
                              "freeweight",
                              "A small home setup, such as dumbbells and bodyweight moves",
                            )
                          }
                          className="min-h-[44px] rounded-xl bg-[var(--accent)] px-3 text-sm text-[var(--on-accent)]"
                        >
                          Home basics
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {open && noteByCategory[category.id] ? (
                    <p className="px-4 pb-3 text-xs text-[var(--ink-muted)]">{noteByCategory[category.id]}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            What do you want from training?
          </h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {FOOD_GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGoal(g.id)}
                className={`min-h-[64px] rounded-xl border px-4 py-3 text-left text-sm ${
                  goal === g.id
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                    : "border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                <span className="block font-medium text-[var(--ink)]">{g.label}</span>
                <span className="mt-1 block text-xs text-[var(--ink-muted)]">{g.hint}</span>
              </button>
            ))}
          </div>
          {needsIntensity ? (
            <div className="space-y-2">
              <p className="text-sm text-[var(--ink-muted)]">How quickly?</p>
              <div className="flex flex-wrap gap-2">
                {GOAL_INTENSITIES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setIntensity(item.id)}
                    className={`min-h-[44px] rounded-xl px-4 text-sm ${
                      intensity === item.id
                        ? "bg-[var(--accent)] text-[var(--on-accent)]"
                        : "border border-[var(--line)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {needsCut || needsBulk ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {needsCut ? (
                <label className="space-y-1.5 text-sm">
                  <span className="text-[var(--ink-muted)]">
                    {goal === "cut_then_build" ? `Cut to (${bodyWeightUnit})` : `Goal weight (${bodyWeightUnit})`}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    step="any"
                    value={cutWeight}
                    onChange={(e) => setCutWeight(e.target.value)}
                    className="block w-28 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                  />
                </label>
              ) : null}
              {needsBulk ? (
                <label className="space-y-1.5 text-sm">
                  <span className="text-[var(--ink-muted)]">
                    {goal === "cut_then_build" ? `Build to (${bodyWeightUnit})` : `Goal weight (${bodyWeightUnit})`}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    step="any"
                    value={bulkWeight}
                    onChange={(e) => setBulkWeight(e.target.value)}
                    className="block w-28 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                  />
                </label>
              ) : null}
            </div>
          ) : null}
          <label className="block max-w-xs space-y-1.5 text-sm">
            <span className="text-[var(--ink-muted)]">How many days a week?</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={7}
              value={daysPerWeek}
              onChange={(e) => setDaysPerWeek(e.target.value)}
              className="block w-24 min-h-[48px] rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
            />
          </label>
          <div className="space-y-2">
            <p className="text-sm text-[var(--ink-muted)]">How should plan names look?</p>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => setSessionTitleStyle("muscle_list")}
                className={`min-h-[64px] rounded-xl border px-4 py-3 text-left text-sm ${
                  sessionTitleStyle === "muscle_list"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                    : "border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                <span className="block font-medium text-[var(--ink)]">By muscles</span>
                <span className="mt-1 block text-xs text-[var(--ink-muted)]">Names like chest and arms, or legs</span>
              </button>
              <button
                type="button"
                onClick={() => setSessionTitleStyle("ppl")}
                className={`min-h-[64px] rounded-xl border px-4 py-3 text-left text-sm ${
                  sessionTitleStyle === "ppl"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                    : "border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                <span className="block font-medium text-[var(--ink)]">By day type</span>
                <span className="mt-1 block text-xs text-[var(--ink-muted)]">
                  Push, pull, or legs days
                </span>
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            Suggested starting points
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            Easy first numbers if you have no history. After you log a set, later workouts adjust from what you actually did.
          </p>
          {preview?.length ? (
            <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] text-sm">
              {preview.map((p) => (
                <li key={p.family} className="flex justify-between gap-3 px-4 py-3">
                  <span className="text-[var(--ink)]">{p.label.split(" · ")[0]}</span>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {p.weight > 0 ? `${p.weight}${p.weightUnit}` : "Bodyweight"} · {p.reps} reps
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">
              {cardioOnly
                ? "Cardio does not need starting weights. You can save and go to your first plan."
                : "No starting weights matched these choices. You can still save, or go back and add more ways to train."}
            </p>
          )}
        </section>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {step > 0 ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStep((s) => s - 1)}
            className="btn-secondary"
          >
            Back
          </button>
        ) : null}
        {step < 3 ? (
          <button
            type="button"
            disabled={pending || (step === 1 && !basicsReady) || (step === 2 && equipment.length === 0)}
            onClick={() => {
              if (step === 1 && !basicsReady) {
                setError("Enter weight, height, and an age between 14 and 90");
                return;
              }
              setError(null);
              setStep((s) => s + 1);
            }}
            className="btn-primary disabled:opacity-60 sm:min-w-[8rem]"
          >
            Continue
          </button>
        ) : null}
        {step === 3 ? (
          <button
            type="button"
            disabled={pending || equipment.length === 0 || !goalWeightReady}
            onClick={() => {
              if (!goalWeightReady) {
                setError(goal === "cut_then_build" ? "Enter the cut-to and build-to weights" : "Enter a goal weight");
                return;
              }
              runPreview();
            }}
            className="btn-primary disabled:opacity-60 sm:min-w-[10rem]"
          >
            {pending ? "Working…" : "See suggestions"}
          </button>
        ) : null}
        {step === 4 ? (
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="btn-primary disabled:opacity-60 sm:min-w-[10rem]"
          >
            {pending ? "Saving…" : "Save & go to plans"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
