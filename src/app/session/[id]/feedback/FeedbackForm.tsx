"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { FeedbackDifficulty, PainLevel, WorkoutFeedbackView } from "@/lib/feedback/feedback";

const DIFFICULTY: { id: FeedbackDifficulty; label: string }[] = [
  { id: "easy", label: "Easy" },
  { id: "moderate", label: "Moderate" },
  { id: "hard", label: "Hard" },
  { id: "extremely_difficult", label: "Very hard" },
  { id: "failed_prescribed_reps", label: "Missed reps" },
];

const PAIN: { id: PainLevel; label: string }[] = [
  { id: "none", label: "None" },
  { id: "minor_discomfort", label: "Mild" },
  { id: "significant_pain", label: "Pain" },
];

export function FeedbackForm({ initial }: { initial: WorkoutFeedbackView }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<FeedbackDifficulty | "">(initial.difficulty ?? "");
  const [sessionRpe, setSessionRpe] = useState(initial.sessionRpe != null ? String(initial.sessionRpe) : "");
  const [fatigue, setFatigue] = useState(initial.fatigue != null ? String(initial.fatigue) : "");
  const [painLevel, setPainLevel] = useState<PainLevel | "">(initial.painLevel ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [exerciseNotes, setExerciseNotes] = useState<Record<string, { difficulty: FeedbackDifficulty | ""; notes: string }>>(
    () => {
      const init: Record<string, { difficulty: FeedbackDifficulty | ""; notes: string }> = {};
      for (const ex of initial.exercises) {
        init[ex.workoutExerciseId] = { difficulty: ex.difficulty ?? "", notes: ex.notes ?? "" };
      }
      return init;
    },
  );

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/workouts/${initial.workoutId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          difficulty: difficulty || null,
          sessionRpe: sessionRpe ? Number(sessionRpe) : null,
          fatigue: fatigue ? Number(fatigue) : null,
          painLevel: painLevel || null,
          notes,
          exercises: initial.exercises.map((ex) => ({
            workoutExerciseId: ex.workoutExerciseId,
            difficulty: exerciseNotes[ex.workoutExerciseId]?.difficulty || null,
            notes: exerciseNotes[ex.workoutExerciseId]?.notes ?? "",
          })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save feedback");
        return;
      }
      router.push("/session");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <fieldset className="space-y-2">
        <legend className="text-sm text-[var(--ink-muted)]">How did the session feel?</legend>
        <div className="flex flex-wrap gap-2">
          {DIFFICULTY.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDifficulty(item.id)}
              className={difficulty === item.id ? "btn-primary !min-h-0 !px-3 !py-2 text-sm" : "btn-secondary !min-h-0 !px-3 !py-2 text-sm"}
            >
              {item.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Effort, 1 to 10</span>
          <input
            inputMode="decimal"
            value={sessionRpe}
            onChange={(e) => setSessionRpe(e.target.value)}
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Fatigue, 1 to 5</span>
          <input
            inputMode="numeric"
            value={fatigue}
            onChange={(e) => setFatigue(e.target.value)}
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm text-[var(--ink-muted)]">Pain or discomfort</legend>
        <div className="flex flex-wrap gap-2">
          {PAIN.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPainLevel(item.id)}
              className={painLevel === item.id ? "btn-primary !min-h-0 !px-3 !py-2 text-sm" : "btn-secondary !min-h-0 !px-3 !py-2 text-sm"}
            >
              {item.label}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Notes</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="block w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2"
        />
      </label>

      <section className="space-y-3">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Lifts</h2>
        {initial.exercises.map((ex) => (
          <div key={ex.workoutExerciseId} className="surface space-y-2 px-4 py-3">
            <p className="text-sm font-medium text-[var(--ink)]">
              {ex.exerciseName}
              {ex.variantName ? <span className="font-normal text-[var(--ink-muted)]"> · {ex.variantName}</span> : null}
            </p>
            <div className="flex flex-wrap gap-2">
              {DIFFICULTY.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setExerciseNotes((prev) => ({
                      ...prev,
                      [ex.workoutExerciseId]: {
                        difficulty: item.id,
                        notes: prev[ex.workoutExerciseId]?.notes ?? "",
                      },
                    }))
                  }
                  className={
                    exerciseNotes[ex.workoutExerciseId]?.difficulty === item.id
                      ? "btn-primary !min-h-0 !px-3 !py-2 text-xs"
                      : "btn-secondary !min-h-0 !px-3 !py-2 text-xs"
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </section>

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={save} className="btn-primary disabled:opacity-60">
          {pending ? "Saving…" : "Save feedback"}
        </button>
        <button type="button" onClick={() => router.push("/session")} className="btn-secondary">
          Skip
        </button>
      </div>
    </div>
  );
}
