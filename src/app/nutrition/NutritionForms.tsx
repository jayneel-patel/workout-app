"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { DailyMetric } from "@/lib/nutrition/metrics";
import type { MealView } from "@/lib/nutrition/meals";
import type { NutritionSettings } from "@/lib/nutrition/profile";
import type { ActivityLevel, CalorieGoal } from "@/lib/nutrition/tdee";

const fieldClass =
  "block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3 text-[var(--ink)]";

function text(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

export function DayForm({ date, day, weightUnit }: { date: string; day: DailyMetric | null; weightUnit: "lb" | "kg" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [morningWeight, setMorningWeight] = useState(text(day?.morningWeight));
  const [calories, setCalories] = useState(text(day?.calories));
  const [proteinG, setProteinG] = useState(text(day?.proteinG));
  const [carbsG, setCarbsG] = useState(text(day?.carbsG));
  const [fatG, setFatG] = useState(text(day?.fatG));
  const [sleepMinutes, setSleepMinutes] = useState(text(day?.sleepMinutes));
  const [steps, setSteps] = useState(text(day?.steps));
  const [notes, setNotes] = useState(day?.notes ?? "");

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/day", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          metricDate: date,
          morningWeight,
          calories,
          proteinG,
          carbsG,
          fatG,
          sleepMinutes,
          steps,
          notes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save that day");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="surface space-y-3 p-4">
      <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">This day</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Morning weight ({weightUnit})</span>
          <input inputMode="decimal" value={morningWeight} onChange={(e) => setMorningWeight(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Calories</span>
          <input inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Protein (g)</span>
          <input inputMode="decimal" value={proteinG} onChange={(e) => setProteinG(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Carbs (g)</span>
          <input inputMode="decimal" value={carbsG} onChange={(e) => setCarbsG(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Fat (g)</span>
          <input inputMode="decimal" value={fatG} onChange={(e) => setFatG(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Sleep (minutes)</span>
          <input inputMode="numeric" value={sleepMinutes} onChange={(e) => setSleepMinutes(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Steps</span>
          <input inputMode="numeric" value={steps} onChange={(e) => setSteps(e.target.value)} className={fieldClass} />
        </label>
      </div>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Notes</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${fieldClass} py-2`} />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="button" disabled={pending} onClick={save} className="btn-primary disabled:opacity-60">
        {pending ? "Saving…" : "Save day"}
      </button>
    </div>
  );
}

export function MealForm({ date }: { date: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mealName, setMealName] = useState("");
  const [foodName, setFoodName] = useState("");
  const [calories, setCalories] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: date,
          mealName,
          calories: calories ? Number(calories) : null,
          proteinG: proteinG ? Number(proteinG) : null,
          carbsG: carbsG ? Number(carbsG) : null,
          fatG: fatG ? Number(fatG) : null,
          items: foodName.trim()
            ? [
                {
                  foodName,
                  calories: calories ? Number(calories) : null,
                  proteinG: proteinG ? Number(proteinG) : null,
                  carbsG: carbsG ? Number(carbsG) : null,
                  fatG: fatG ? Number(fatG) : null,
                },
              ]
            : [],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save meal");
        return;
      }
      setMealName("");
      setFoodName("");
      setCalories("");
      setProteinG("");
      setCarbsG("");
      setFatG("");
      router.refresh();
    });
  }

  return (
    <div className="surface space-y-3 p-4">
      <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Add a meal</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Meal</span>
          <input value={mealName} onChange={(e) => setMealName(e.target.value)} placeholder="Lunch" className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Food</span>
          <input value={foodName} onChange={(e) => setFoodName(e.target.value)} placeholder="Chicken and rice" className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Calories</span>
          <input inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Protein (g)</span>
          <input inputMode="decimal" value={proteinG} onChange={(e) => setProteinG(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Carbs (g)</span>
          <input inputMode="decimal" value={carbsG} onChange={(e) => setCarbsG(e.target.value)} className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Fat (g)</span>
          <input inputMode="decimal" value={fatG} onChange={(e) => setFatG(e.target.value)} className={fieldClass} />
        </label>
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="button" disabled={pending} onClick={save} className="btn-secondary disabled:opacity-60">
        {pending ? "Saving…" : "Save meal"}
      </button>
    </div>
  );
}

export function MealList({ meals }: { meals: MealView[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (!meals.length) return <p className="text-sm text-[var(--ink-muted)]">No meals logged for this day.</p>;
  return (
    <ul className="space-y-2">
      {meals.map((meal) => (
        <li key={meal.id} className="surface flex flex-wrap items-start justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-medium text-[var(--ink)]">{meal.mealName || "Meal"}</p>
            <p className="text-sm text-[var(--ink-muted)]">
              {meal.items.map((item) => item.foodName).join(", ") || "No foods listed"}
              {meal.calories != null ? ` · ${meal.calories} kcal` : ""}
            </p>
          </div>
          <button
            type="button"
            disabled={pending}
            className="text-sm text-[var(--ink-muted)] hover:text-[var(--danger)]"
            onClick={() =>
              startTransition(async () => {
                await fetch(`/api/nutrition/meals/${meal.id}`, { method: "DELETE" });
                router.refresh();
              })
            }
          >
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MeasurementForm({ date }: { date: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [site, setSite] = useState("waist");
  const [value, setValue] = useState("");

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/measurements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ measuredOn: date, site, value: Number(value), unit: "in" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save measurement");
        return;
      }
      setValue("");
      router.refresh();
    });
  }

  return (
    <div className="surface space-y-3 p-4">
      <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Measurement</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Site</span>
          <select value={site} onChange={(e) => setSite(e.target.value)} className={fieldClass}>
            {["waist", "chest", "hips", "arm", "thigh", "neck", "other"].map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Inches</span>
          <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={fieldClass} />
        </label>
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="button" disabled={pending || !value} onClick={save} className="btn-secondary disabled:opacity-60">
        {pending ? "Saving…" : "Save measurement"}
      </button>
    </div>
  );
}

export function SettingsForm({ settings }: { settings: NutritionSettings }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [activity, setActivity] = useState<ActivityLevel>(settings.activity);
  const [goal, setGoal] = useState<CalorieGoal>(settings.goal);
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activity, goal }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save settings");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="surface space-y-3 p-4">
      <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Calorie target</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Activity</span>
          <select value={activity} onChange={(e) => setActivity(e.target.value as ActivityLevel)} className={fieldClass}>
            <option value="sedentary">Mostly sitting</option>
            <option value="light">Light activity</option>
            <option value="moderate">Training most days</option>
            <option value="active">Hard training</option>
            <option value="very_active">Very hard training</option>
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Goal</span>
          <select value={goal} onChange={(e) => setGoal(e.target.value as CalorieGoal)} className={fieldClass}>
            <option value="cut">Lose weight</option>
            <option value="maintain">Maintain</option>
            <option value="gain">Gain weight</option>
          </select>
        </label>
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="button" disabled={pending} onClick={save} className="btn-secondary disabled:opacity-60">
        {pending ? "Saving…" : "Save target"}
      </button>
    </div>
  );
}

export function MfpImportForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const csv = await file.text();
      const res = await fetch("/api/nutrition/import-mfp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; imported?: number };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t import that file");
        return;
      }
      setMessage(`Imported ${data.imported ?? 0} days.`);
      router.refresh();
    });
  }

  return (
    <div className="surface space-y-3 p-4">
      <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">MyFitnessPal CSV</h2>
      <p className="text-sm text-[var(--ink-muted)]">
        Upload a nutrition export with Date and Calories. Meal rows on the same day are added together.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        disabled={pending}
        onChange={(e) => onFile(e.target.files?.[0])}
        className="block w-full text-sm text-[var(--ink-muted)]"
      />
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-[var(--accent)]">{message}</p> : null}
    </div>
  );
}
