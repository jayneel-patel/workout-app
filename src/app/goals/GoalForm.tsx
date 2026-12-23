"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { MovementPicker } from "@/components/MovementPicker";

export function GoalForm({ exercises: initialExercises }: { exercises: { id: string; name: string; searchText?: string }[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exercises, setExercises] = useState(initialExercises);
  const [exerciseId, setExerciseId] = useState(exercises[0]?.id ?? "");
  const [targetValue, setTargetValue] = useState("");
  const [targetReps, setTargetReps] = useState("5");
  const [targetDate, setTargetDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId,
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
          <span className="text-[var(--ink-muted)]">By date</span>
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
