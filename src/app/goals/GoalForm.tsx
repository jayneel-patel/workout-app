"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { MovementPicker } from "@/components/MovementPicker";

export function GoalForm({ exercises: initialExercises }: { exercises: { id: string; name: string; searchText?: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exercises, setExercises] = useState(initialExercises);
  const [exerciseId, setExerciseId] = useState(exercises[0]?.id ?? "");
  const [variantId, setVariantId] = useState("");
  const [variants, setVariants] = useState<{ id: string; name: string }[]>([]);
  const [targetValue, setTargetValue] = useState("");
  const [targetReps, setTargetReps] = useState("5");
  const [targetDate, setTargetDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!exerciseId) {
      setVariants([]);
      setVariantId("");
      return;
    }
    let cancelled = false;
    void fetch(`/api/exercises/${exerciseId}/variants`)
      .then((res) => res.json() as Promise<{ variants?: { id: string; name: string }[] }>)
      .then((data) => {
        if (cancelled) return;
        const next = data.variants ?? [];
        setVariants(next);
        setVariantId((current) => (next.some((variant) => variant.id === current) ? current : next[0]?.id ?? ""));
      })
      .catch(() => {
        if (!cancelled) setVariants([]);
      });
    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId,
          variantId: variantId || null,
          targetValue: Number(targetValue),
          targetReps: Number(targetReps) || 1,
          targetDate: targetDate || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save goal");
        return;
      }
      setTargetValue("");
      router.refresh();
    });
  }

  return (
    <div className="surface space-y-3 p-4">
      <MovementPicker
        aria-label="Goal lift"
        exercises={exercises}
        value={exerciseId}
        onChange={setExerciseId}
        onExerciseCreated={(exercise) => {
          setExercises((prev) => (prev.some((item) => item.id === exercise.id) ? prev : [...prev, exercise]));
          setExerciseId(exercise.id);
        }}
      />
      {variants.length ? (
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Setup</span>
          <select
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          >
            {variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">This movement has no saved setups yet. The goal will follow the lift itself.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Target weight</span>
          <input
            inputMode="decimal"
            value={targetValue}
            onChange={(e) => setTargetValue(e.target.value)}
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">For reps</span>
          <input
            inputMode="numeric"
            value={targetReps}
            onChange={(e) => setTargetReps(e.target.value)}
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">By date, optional</span>
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
      </div>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="button" disabled={pending || !exerciseId || !targetValue} onClick={save} className="btn-primary disabled:opacity-60">
        {pending ? "Saving…" : "Add goal"}
      </button>
    </div>
  );
}

export function GoalStatusButton({ goalId, status }: { goalId: string; status: "paused" | "abandoned" | "active" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const label = status === "paused" ? "Pause" : status === "abandoned" ? "Drop" : "Resume";
  return (
    <button
      type="button"
      disabled={pending}
      className="btn-secondary !min-h-[44px] px-3 text-sm md:!min-h-0 md:py-2"
      onClick={() =>
        startTransition(async () => {
          await fetch(`/api/goals/${goalId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status }),
          });
          router.refresh();
        })
      }
    >
      {label}
    </button>
  );
}
