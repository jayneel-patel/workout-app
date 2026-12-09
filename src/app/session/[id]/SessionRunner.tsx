"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type SetRow = {
  id: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  weightUnit: string;
  weightKind: string;
};

type ExerciseBlock = {
  workoutExerciseId: string;
  exerciseName: string;
  variantName: string | null;
  suggestionLabel: string;
  suggestionWeight: number | null;
  suggestionReps: number | null;
  sets: SetRow[];
};

export function SessionRunner({
  workoutId,
  status,
  exercises: initial,
}: {
  workoutId: string;
  status: string;
  exercises: ExerciseBlock[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exercises, setExercises] = useState(initial);
  const [drafts, setDrafts] = useState<Record<string, { weight: string; reps: string }>>(() => {
    const init: Record<string, { weight: string; reps: string }> = {};
    for (const ex of initial) {
      init[ex.workoutExerciseId] = {
        weight: ex.suggestionWeight != null ? String(ex.suggestionWeight) : "",
        reps: ex.suggestionReps != null ? String(ex.suggestionReps) : "",
      };
    }
    return init;
  });
  const [error, setError] = useState<string | null>(null);
  const active = status === "in_progress" || status === "planned";

  function logSet(workoutExerciseId: string) {
    const draft = drafts[workoutExerciseId] ?? { weight: "", reps: "" };
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/sets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workoutExerciseId,
          weight: draft.weight === "" ? null : Number(draft.weight),
          reps: draft.reps === "" ? null : Number(draft.reps),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to log set");
        return;
      }
      setExercises((prev) =>
        prev.map((ex) =>
          ex.workoutExerciseId !== workoutExerciseId
            ? ex
            : {
                ...ex,
                sets: [
                  ...ex.sets,
                  {
                    id: data.setId,
                    setNumber: data.setNumber,
                    weight: data.weight,
                    reps: data.reps,
                    weightUnit: "lb",
                    weightKind: "external",
                  },
                ],
              },
        ),
      );
      router.refresh();
    });
  }

  function complete(as: "completed_as_prescribed" | "modified") {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: as }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to complete");
        return;
      }
      router.push("/session");
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {exercises.map((ex) => {
        const draft = drafts[ex.workoutExerciseId] ?? { weight: "", reps: "" };
        return (
          <section key={ex.workoutExerciseId} className="space-y-3 border-t border-[var(--line)] pt-5">
            <div>
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                {ex.exerciseName}
                {ex.variantName ? (
                  <span className="font-normal text-[var(--ink-muted)]"> · {ex.variantName}</span>
                ) : null}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">Suggest: {ex.suggestionLabel}</p>
            </div>

            {ex.sets.length > 0 ? (
              <ul className="space-y-1 text-sm tabular-nums text-[var(--ink)]">
                {ex.sets.map((s) => (
                  <li key={s.id}>
                    Set {s.setNumber}:{" "}
                    {s.weight != null ? `${s.weight}${s.weightUnit === "lb" || s.weightUnit === "kg" ? s.weightUnit : ""}` : "BW"}{" "}
                    × {s.reps ?? "—"}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--ink-muted)]">No sets yet.</p>
            )}

            {active ? (
              <div className="flex flex-wrap items-end gap-2">
                <label className="space-y-1 text-sm">
                  <span className="text-[var(--ink-muted)]">Weight</span>
                  <input
                    type="number"
                    step="any"
                    value={draft.weight}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [ex.workoutExerciseId]: { ...draft, weight: e.target.value },
                      }))
                    }
                    className="block w-24 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span className="text-[var(--ink-muted)]">Reps</span>
                  <input
                    type="number"
                    step="any"
                    value={draft.reps}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [ex.workoutExerciseId]: { ...draft, reps: e.target.value },
                      }))
                    }
                    className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                  />
                </label>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => logSet(ex.workoutExerciseId)}
                  className="rounded-md bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  Log set
                </button>
              </div>
            ) : null}
          </section>
        );
      })}

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {active ? (
        <div className="flex flex-wrap gap-3 border-t border-[var(--line)] pt-6">
          <button
            type="button"
            disabled={pending}
            onClick={() => complete("completed_as_prescribed")}
            className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
          >
            Complete as prescribed
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => complete("modified")}
            className="rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] disabled:opacity-60"
          >
            Complete as modified
          </button>
        </div>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">This session is closed ({status.replace(/_/g, " ")}).</p>
      )}
    </div>
  );
}
