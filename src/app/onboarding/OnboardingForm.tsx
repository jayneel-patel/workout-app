"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { EquipmentOption, ExperienceLevel, OnboardingAnswers, Sex, StartingLoad, TrainingGoal } from "@/lib/onboarding/types";

const EXPERIENCE: { id: ExperienceLevel; label: string; hint: string }[] = [
  { id: "beginner", label: "Beginner", hint: "New or back after a long break" },
  { id: "novice", label: "Novice", hint: "A few months of consistent training" },
  { id: "intermediate", label: "Intermediate", hint: "1–3+ years, solid form" },
  { id: "advanced", label: "Advanced", hint: "Years of progressive overload" },
];

const EQUIPMENT: { id: EquipmentOption; label: string }[] = [
  { id: "barbell", label: "Barbell" },
  { id: "dumbbell", label: "Dumbbells" },
  { id: "cable", label: "Cables" },
  { id: "machines", label: "Machines" },
  { id: "smith", label: "Smith machine" },
  { id: "bodyweight", label: "Bodyweight" },
  { id: "home_minimal", label: "Home / minimal" },
];

const GOALS: { id: TrainingGoal; label: string }[] = [
  { id: "hypertrophy", label: "Build muscle" },
  { id: "strength", label: "Get stronger" },
  { id: "general", label: "General fitness" },
  { id: "fat_loss", label: "Fat loss / conditioning" },
];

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
  const [heightCm, setHeightCm] = useState(initial?.heightCm != null ? String(initial.heightCm) : "");
  const [ageYears, setAgeYears] = useState(initial?.ageYears != null ? String(initial.ageYears) : "");
  const [equipment, setEquipment] = useState<EquipmentOption[]>(
    initial?.equipment?.length ? initial.equipment : ["barbell", "dumbbell", "cable", "machines"],
  );
  const [goal, setGoal] = useState<TrainingGoal>(initial?.goal ?? "hypertrophy");
  const [daysPerWeek, setDaysPerWeek] = useState(String(initial?.daysPerWeek ?? 4));
  const [sessionTitleStyle, setSessionTitleStyle] = useState<"ppl" | "muscle_list">(
    initial?.sessionTitleStyle ?? "ppl",
  );

  const answers: OnboardingAnswers = useMemo(
    () => ({
      displayName: displayName.trim() || undefined,
      experience,
      sex,
      bodyWeight: Number(bodyWeight) || 0,
      bodyWeightUnit,
      heightCm: heightCm ? Number(heightCm) : null,
      ageYears: ageYears ? Number(ageYears) : null,
      equipment,
      goal,
      daysPerWeek: Number(daysPerWeek) || 3,
      sessionTitleStyle,
    }),
    [
      displayName,
      experience,
      sex,
      bodyWeight,
      bodyWeightUnit,
      heightCm,
      ageYears,
      equipment,
      goal,
      daysPerWeek,
      sessionTitleStyle,
    ],
  );

  function toggleEquipment(id: EquipmentOption) {
    setEquipment((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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
        setError(data.error ?? "Preview failed");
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
        setError(data.error ?? "Save failed");
        return;
      }
      const seeded = data.templates?.created?.length ?? 0;
      router.push(seeded ? `/templates?seeded=${seeded}` : "/templates");
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2 text-xs text-[var(--ink-muted)]">
        {["You", "Body", "Gym", "Goals", "Starts"].map((label, i) => (
          <span
            key={label}
            className={`rounded-md px-2.5 py-1 ${
              step === i ? "bg-[var(--accent)] text-white" : "border border-[var(--line)]"
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      {step === 0 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            Experience
          </h2>
          <label className="block space-y-1 text-sm">
            <span className="text-[var(--ink-muted)]">Display name</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="block w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              placeholder="Optional"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXPERIENCE.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setExperience(e.id)}
                className={`rounded-md border px-4 py-3 text-left text-sm transition ${
                  experience === e.id
                    ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--ink)]"
                    : "border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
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
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  sex === id
                    ? "bg-[var(--accent-deep)] text-white"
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
            Body
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1 text-sm">
              <span className="text-[var(--ink-muted)]">Body weight</span>
              <input
                type="number"
                min={1}
                step="any"
                required
                value={bodyWeight}
                onChange={(e) => setBodyWeight(e.target.value)}
                className="block w-28 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
            <div className="flex gap-1 pb-0.5">
              {(["lb", "kg"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setBodyWeightUnit(u)}
                  className={`rounded-md px-3 py-2 text-xs font-medium ${
                    bodyWeightUnit === u
                      ? "bg-[var(--accent)] text-white"
                      : "border border-[var(--line)] text-[var(--ink-muted)]"
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
            <label className="space-y-1 text-sm">
              <span className="text-[var(--ink-muted)]">Height (cm)</span>
              <input
                type="number"
                min={1}
                step="any"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="block w-28 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-[var(--ink-muted)]">Age</span>
              <input
                type="number"
                min={1}
                value={ageYears}
                onChange={(e) => setAgeYears(e.target.value)}
                className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
              />
            </label>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Used only to estimate first-session loads when you have no history. You can change these later.
          </p>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            Equipment
          </h2>
          <div className="flex flex-wrap gap-2">
            {EQUIPMENT.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => toggleEquipment(e.id)}
                className={`rounded-md px-3 py-2 text-sm ${
                  equipment.includes(e.id)
                    ? "bg-[var(--accent)] text-white"
                    : "border border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                {e.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            Goals
          </h2>
          <div className="flex flex-wrap gap-2">
            {GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGoal(g.id)}
                className={`rounded-md px-3 py-2 text-sm ${
                  goal === g.id
                    ? "bg-[var(--accent)] text-white"
                    : "border border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <label className="block max-w-xs space-y-1 text-sm">
            <span className="text-[var(--ink-muted)]">Days per week</span>
            <input
              type="number"
              min={1}
              max={7}
              value={daysPerWeek}
              onChange={(e) => setDaysPerWeek(e.target.value)}
              className="block w-24 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
            />
          </label>
          <div className="space-y-2">
            <p className="text-sm text-[var(--ink-muted)]">How should session titles read?</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSessionTitleStyle("ppl")}
                className={`rounded-md px-3 py-2 text-sm ${
                  sessionTitleStyle === "ppl"
                    ? "bg-[var(--accent)] text-white"
                    : "border border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                Push / Pull / Legs
              </button>
              <button
                type="button"
                onClick={() => setSessionTitleStyle("muscle_list")}
                className={`rounded-md px-3 py-2 text-sm ${
                  sessionTitleStyle === "muscle_list"
                    ? "bg-[var(--accent)] text-white"
                    : "border border-[var(--line)] text-[var(--ink-muted)]"
                }`}
              >
                Muscle groups (Chest, Triceps)
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {step === 4 ? (
        <section className="space-y-4">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
            Starting estimates
          </h2>
          <p className="text-sm text-[var(--ink-muted)]">
            Conservative openers for when you have no logged history. Live sessions still adapt after set 1 — these are
            only a launchpad.
          </p>
          {preview?.length ? (
            <ul className="divide-y divide-[var(--line)]/70 text-sm">
              {preview.map((p) => (
                <li key={p.family} className="flex justify-between gap-3 py-2">
                  <span className="text-[var(--ink)]">{p.label.split(" · ")[0]}</span>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {p.weight > 0 ? `${p.weight}${p.weightUnit}` : "BW"} × {p.reps}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">No loads matched your equipment — go back and add more.</p>
          )}
        </section>
      ) : null}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <div className="flex flex-wrap gap-3">
        {step > 0 ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => setStep((s) => s - 1)}
            className="rounded-md border border-[var(--line)] px-4 py-2.5 text-sm text-[var(--ink)]"
          >
            Back
          </button>
        ) : null}
        {step < 3 ? (
          <button
            type="button"
            disabled={pending || (step === 1 && !(Number(bodyWeight) > 0))}
            onClick={() => setStep((s) => s + 1)}
            className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            Continue
          </button>
        ) : null}
        {step === 3 ? (
          <button
            type="button"
            disabled={pending || equipment.length === 0}
            onClick={runPreview}
            className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {pending ? "Estimating…" : "Preview starting loads"}
          </button>
        ) : null}
        {step === 4 ? (
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save & continue"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
