"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  FOOD_GOALS,
  GOAL_INTENSITIES,
  goalNeedsBulkWeight,
  goalNeedsCutWeight,
  goalNeedsIntensity,
  type FoodGoal,
  type GoalIntensity,
} from "@/lib/nutrition/plan";
import { feetInchesFromCm, type NutritionProfile } from "@/lib/nutrition/setup";

const fieldClass =
  "block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3 text-[var(--ink)]";

function text(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

export function SetupForm({ profile }: { profile: NutritionProfile | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const height = profile ? feetInchesFromCm(profile.heightCm) : { feet: "", inches: "" };
  const [sex, setSex] = useState(profile?.sex ?? "");
  const [ageYears, setAgeYears] = useState(text(profile?.ageYears));
  const [heightFeet, setHeightFeet] = useState(height.feet === "" ? "" : String(height.feet));
  const [heightInches, setHeightInches] = useState(height.inches === "" ? "" : String(height.inches));
  const [weight, setWeight] = useState(text(profile?.weight));
  const [weightUnit, setWeightUnit] = useState<"lb" | "kg">(profile?.weightUnit ?? "lb");
  const [goal, setGoal] = useState<FoodGoal | "">(profile?.goal ?? "");
  const [intensity, setIntensity] = useState<GoalIntensity>(profile?.intensity ?? "steady");
  const [cutWeight, setCutWeight] = useState(text(profile?.cutWeight));
  const [bulkWeight, setBulkWeight] = useState(text(profile?.bulkWeight));

  const needsCut = goal !== "" && goalNeedsCutWeight(goal);
  const needsBulk = goal !== "" && goalNeedsBulkWeight(goal);
  const needsIntensity = goal !== "" && goalNeedsIntensity(goal);

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sex,
          ageYears,
          heightUnit: "ft",
          heightFeet,
          heightInches,
          weight,
          weightUnit,
          goal,
          intensity: needsIntensity ? intensity : "steady",
          cutWeight: needsCut ? cutWeight : null,
          bulkWeight: needsBulk ? bulkWeight : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save setup");
        return;
      }
      router.refresh();
    });
  }

  function removePlan() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/setup", { method: "DELETE" });
      if (!res.ok) {
        setError("Couldn’t remove the food plan");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-muted)]">
        Add the basics and pick a goal. Calories, protein, and the pace come from that. You can change those numbers later.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Sex</span>
          <select value={sex} onChange={(e) => setSex(e.target.value)} className={fieldClass}>
            <option value="">Choose</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="unspecified">Prefer not to say</option>
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Age</span>
          <input inputMode="numeric" value={ageYears} onChange={(e) => setAgeYears(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Height, feet</span>
          <input inputMode="numeric" value={heightFeet} onChange={(e) => setHeightFeet(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Height, inches</span>
          <input inputMode="decimal" value={heightInches} onChange={(e) => setHeightInches(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Current weight</span>
          <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Weight unit</span>
          <select value={weightUnit} onChange={(e) => setWeightUnit(e.target.value as "lb" | "kg")} className={fieldClass}>
            <option value="lb">lb</option>
            <option value="kg">kg</option>
          </select>
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-sm text-[var(--ink-muted)]">Goal</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {FOOD_GOALS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setGoal(item.id)}
              className={`rounded-[var(--radius)] border px-3 py-3 text-left ${
                goal === item.id
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                  : "border-[var(--line)] text-[var(--ink)]"
              }`}
            >
              <span className="block text-sm font-medium">{item.label}</span>
              <span className="mt-1 block text-xs text-[var(--ink-muted)]">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {needsIntensity ? (
        <div className="space-y-2">
          <p className="text-sm text-[var(--ink-muted)]">Pace</p>
          <div className="flex flex-wrap gap-2">
            {GOAL_INTENSITIES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setIntensity(item.id)}
                className={intensity === item.id ? "btn-primary !min-h-0 !px-3 !py-2 text-sm" : "btn-secondary !min-h-0 !px-3 !py-2 text-sm"}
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
                {goal === "cut_then_build" ? `Cut to (${weightUnit})` : `Goal weight (${weightUnit}), optional`}
              </span>
              <input inputMode="decimal" value={cutWeight} onChange={(e) => setCutWeight(e.target.value)} className={fieldClass} />
            </label>
          ) : null}
          {needsBulk ? (
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--ink-muted)]">
                {goal === "cut_then_build" ? `Build to (${weightUnit})` : `Goal weight (${weightUnit}), optional`}
              </span>
              <input inputMode="decimal" value={bulkWeight} onChange={(e) => setBulkWeight(e.target.value)} className={fieldClass} />
            </label>
          ) : null}
        </div>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={save} className="btn-primary disabled:opacity-60">
          {pending ? "Saving…" : profile ? "Update goal" : "Start food plan"}
        </button>
        {profile ? (
          <button type="button" disabled={pending} onClick={removePlan} className="btn-secondary disabled:opacity-60">
            Remove food plan
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function AdjustPlanForm({
  profile,
  target,
  proteinG,
  fatG,
  carbG,
  automatic,
}: {
  profile: NutritionProfile;
  target: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbG: number | null;
  automatic: { target: number | null; proteinG: number | null; fatG: number | null; carbG: number | null };
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [calorieTarget, setCalorieTarget] = useState(text(profile.overrides.calorieTarget ?? target));
  const [protein, setProtein] = useState(text(profile.overrides.proteinG ?? proteinG));
  const [fat, setFat] = useState(text(profile.overrides.fatG ?? fatG));
  const [carb, setCarb] = useState(text(profile.overrides.carbG ?? carbG));

  useEffect(() => {
    setCalorieTarget(text(profile.overrides.calorieTarget ?? target));
    setProtein(text(profile.overrides.proteinG ?? proteinG));
    setFat(text(profile.overrides.fatG ?? fatG));
    setCarb(text(profile.overrides.carbG ?? carbG));
  }, [profile, target, proteinG, fatG, carbG]);

  function kept(value: string, automaticValue: number | null): string {
    if (!value.trim()) return "";
    if (automaticValue != null && Number(value) === automaticValue) return "";
    return value;
  }

  function save(next: { calorieTarget: string; proteinG: string; fatG: string; carbG: string }) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/setup", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          overridesOnly: true,
          overrides: {
            calorieTarget: kept(next.calorieTarget, automatic.target),
            proteinG: kept(next.proteinG, automatic.proteinG),
            fatG: kept(next.fatG, automatic.fatG),
            carbG: kept(next.carbG, automatic.carbG),
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t update those numbers");
        return;
      }
      router.refresh();
    });
  }

  function clearField(field: "calorieTarget" | "proteinG" | "fatG" | "carbG") {
    const next = {
      calorieTarget: field === "calorieTarget" ? "" : calorieTarget,
      proteinG: field === "proteinG" ? "" : protein,
      fatG: field === "fatG" ? "" : fat,
      carbG: field === "carbG" ? "" : carb,
    };
    if (field === "calorieTarget") setCalorieTarget(text(automatic.target));
    if (field === "proteinG") setProtein(text(automatic.proteinG));
    if (field === "fatG") setFat(text(automatic.fatG));
    if (field === "carbG") setCarb(text(automatic.carbG));
    save(next);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--ink-muted)]">
        These numbers were filled in from your goal. Change any of them, or clear one to go back to the automatic value.
      </p>
      <AdjustField
        label="Calorie target"
        value={calorieTarget}
        custom={profile.overrides.calorieTarget != null}
        onChange={setCalorieTarget}
        onClear={() => clearField("calorieTarget")}
      />
      <AdjustField
        label="Protein, grams"
        value={protein}
        custom={profile.overrides.proteinG != null}
        onChange={setProtein}
        onClear={() => clearField("proteinG")}
      />
      <AdjustField
        label="Fat, grams"
        value={fat}
        custom={profile.overrides.fatG != null}
        onChange={setFat}
        onClear={() => clearField("fatG")}
      />
      <AdjustField
        label="Carbs, grams"
        value={carb}
        custom={profile.overrides.carbG != null}
        onChange={setCarb}
        onClear={() => clearField("carbG")}
      />
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => save({ calorieTarget, proteinG: protein, fatG: fat, carbG: carb })}
        className="btn-secondary disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
    </div>
  );
}

function AdjustField({
  label,
  value,
  custom,
  onChange,
  onClear,
}: {
  label: string;
  value: string;
  custom: boolean;
  onChange: (value: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[10rem] flex-1 space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">
          {label}
          {custom ? " · custom" : " · automatic"}
        </span>
        <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} />
      </label>
      {custom ? (
        <button type="button" onClick={onClear} className="btn-secondary !min-h-[48px]">
          Use automatic
        </button>
      ) : null}
    </div>
  );
}
