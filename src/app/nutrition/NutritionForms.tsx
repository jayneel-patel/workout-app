"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { DailyMetric } from "@/lib/nutrition/metrics";
import type { MealView } from "@/lib/nutrition/meals";

const fieldClass =
  "block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3 text-[var(--ink)]";

function text(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

export function DayLogForm({
  date,
  day,
  weightUnit,
  lastWeight,
}: {
  date: string;
  day: DailyMetric | null;
  weightUnit: "lb" | "kg";
  lastWeight: number | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [calories, setCalories] = useState(text(day?.calories));
  const [protein, setProtein] = useState(text(day?.proteinG));
  const [carbs, setCarbs] = useState(text(day?.carbsG));
  const [fat, setFat] = useState(text(day?.fatG));
  const [weight, setWeight] = useState(text(day?.morningWeight));

  function save() {
    setError(null);
    startTransition(async () => {
      const body: Record<string, string> = {
        metricDate: date,
        calories,
        proteinG: protein,
        carbsG: carbs,
        fatG: fat,
        morningWeight: weight,
      };
      const res = await fetch("/api/nutrition/day", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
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
      <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Today</h2>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Calories eaten</span>
        <input
          inputMode="numeric"
          value={calories}
          onChange={(e) => setCalories(e.target.value)}
          placeholder="2400"
          className={fieldClass}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Protein (g), optional</span>
          <input
            inputMode="decimal"
            value={protein}
            onChange={(e) => setProtein(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Carbs (g), optional</span>
          <input
            inputMode="decimal"
            value={carbs}
            onChange={(e) => setCarbs(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Fat (g), optional</span>
          <input
            inputMode="decimal"
            value={fat}
            onChange={(e) => setFat(e.target.value)}
            className={fieldClass}
          />
        </label>
      </div>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Weight ({weightUnit}), only if you weighed in</span>
        <input
          inputMode="decimal"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          placeholder={lastWeight != null ? String(lastWeight) : ""}
          className={fieldClass}
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="button" disabled={pending} onClick={save} className="btn-primary disabled:opacity-60">
        {pending ? "Saving…" : "Save"}
      </button>
    </div>
  );
}

export function MealForm({ date }: { date: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [foodName, setFoodName] = useState("");
  const [calories, setCalories] = useState("");

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/nutrition/meals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mealDate: date,
          mealName: foodName,
          calories: calories ? Number(calories) : null,
          items: foodName.trim() ? [{ foodName, calories: calories ? Number(calories) : null }] : [],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save meal");
        return;
      }
      setFoodName("");
      setCalories("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Food</span>
          <input value={foodName} onChange={(e) => setFoodName(e.target.value)} placeholder="Chicken and rice" className={fieldClass} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Calories</span>
          <input inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value)} className={fieldClass} />
        </label>
        <button type="button" disabled={pending || !calories} onClick={save} className="btn-secondary disabled:opacity-60">
          {pending ? "Saving…" : "Add"}
        </button>
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}

export function MealList({ meals }: { meals: MealView[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (!meals.length) return null;
  return (
    <ul className="space-y-2">
      {meals.map((meal) => (
        <li key={meal.id} className="flex items-center justify-between gap-3 text-sm">
          <span className="text-[var(--ink)]">
            {meal.mealName || meal.items[0]?.foodName || "Meal"}
            {meal.calories != null ? ` · ${meal.calories} kcal` : ""}
          </span>
          <button
            type="button"
            disabled={pending}
            className="text-[var(--ink-muted)] hover:text-[var(--danger)]"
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

export function ImportForms() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function importMfp(file: File | undefined) {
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
      setMessage(`Imported ${data.imported ?? 0} days from MyFitnessPal.`);
      router.refresh();
    });
  }

  function importApple(file: File | undefined) {
    if (!file) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/nutrition/import-apple", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { error?: string; imported?: number };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t import that file");
        return;
      }
      setMessage(`Imported ${data.imported ?? 0} days from Apple Health.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">MyFitnessPal CSV</span>
        <input type="file" accept=".csv,text/csv" disabled={pending} onChange={(e) => importMfp(e.target.files?.[0])} className="block w-full text-sm" />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Apple Health export.xml</span>
        <input type="file" accept=".xml,text/xml" disabled={pending} onChange={(e) => importApple(e.target.files?.[0])} className="block w-full text-sm" />
      </label>
      <p className="text-xs text-[var(--ink-muted)]">
        In Health, export all data, unzip it, and choose export.xml. Imports fill empty days and leave numbers you already logged.
      </p>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {message ? <p className="text-sm text-[var(--accent)]">{message}</p> : null}
    </div>
  );
}
