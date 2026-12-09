"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  applyLighterDayToOpening,
  suggestNextSet,
} from "@/lib/sessions/adaptSets";
import { BiasStepper, Stepper } from "./Stepper";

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
  defaultSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  suggestionLabel: string;
  suggestionWeight: number | null;
  suggestionReps: number | null;
  sets: SetRow[];
};

function draftFromSuggestion(
  ex: ExerciseBlock,
  lighterDay: boolean,
  logged: SetRow[],
  repBias: number,
): { weight: string; reps: string; reason: string } {
  const openingWeight = applyLighterDayToOpening(ex.suggestionWeight, lighterDay && logged.length === 0);
  const biasedOpeningReps =
    ex.suggestionReps != null ? Math.max(0, ex.suggestionReps + repBias) : null;
  const biasedMin = ex.targetRepsMin != null ? Math.max(0, ex.targetRepsMin + repBias) : null;
  const biasedMax = ex.targetRepsMax != null ? Math.max(0, ex.targetRepsMax + repBias) : null;

  const next = suggestNextSet({
    openingWeight: ex.suggestionWeight,
    openingReps: biasedOpeningReps ?? ex.suggestionReps,
    targetRepsMin: biasedMin,
    targetRepsMax: biasedMax,
    lighterDay,
    logged: logged.map((s) => ({
      weight: s.weight,
      reps: s.reps,
      setNumber: s.setNumber,
    })),
  });

  const biasNote = repBias === 0 ? "" : ` · feel ${repBias > 0 ? "+" : ""}${repBias} reps`;

  if (logged.length === 0) {
    return {
      weight: openingWeight != null ? String(openingWeight) : "",
      reps: biasedOpeningReps != null ? String(biasedOpeningReps) : "",
      reason:
        (lighterDay ? "Lighter day — scaled from last session" : ex.suggestionLabel) + biasNote,
    };
  }

  return {
    weight: next.weight != null ? String(next.weight) : "",
    reps: next.reps != null ? String(next.reps) : "",
    reason: next.reason + biasNote,
  };
}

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
  const [lighterDay, setLighterDay] = useState(false);
  /** Session-wide shift vs generated plan (how you feel today). */
  const [planRepBias, setPlanRepBias] = useState(0);
  /** Per-exercise extra shift on top of plan bias. */
  const [exerciseRepBias, setExerciseRepBias] = useState<Record<string, number>>({});
  const [reasons, setReasons] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const ex of initial) init[ex.workoutExerciseId] = ex.suggestionLabel;
    return init;
  });
  const [drafts, setDrafts] = useState<Record<string, { weight: string; reps: string }>>(() => {
    const init: Record<string, { weight: string; reps: string }> = {};
    for (const ex of initial) {
      const d = draftFromSuggestion(ex, false, ex.sets, 0);
      init[ex.workoutExerciseId] = { weight: d.weight, reps: d.reps };
    }
    return init;
  });
  const [error, setError] = useState<string | null>(null);
  const active = status === "in_progress" || status === "planned";

  function totalBias(workoutExerciseId: string): number {
    return planRepBias + (exerciseRepBias[workoutExerciseId] ?? 0);
  }

  function refreshDraftsFromPlan(
    nextPlanBias: number,
    nextExerciseBias: Record<string, number>,
    nextLighter: boolean,
    current: ExerciseBlock[],
  ) {
    const nextDrafts: Record<string, { weight: string; reps: string }> = {};
    const nextReasons: Record<string, string> = {};
    for (const ex of current) {
      const bias = nextPlanBias + (nextExerciseBias[ex.workoutExerciseId] ?? 0);
      const d = draftFromSuggestion(ex, nextLighter, ex.sets, bias);
      nextDrafts[ex.workoutExerciseId] = { weight: d.weight, reps: d.reps };
      nextReasons[ex.workoutExerciseId] = d.reason;
    }
    setDrafts(nextDrafts);
    setReasons(nextReasons);
  }

  const hint = useMemo(
    () =>
      lighterDay
        ? "Lighter day on — opening loads scaled. Use −/+ on reps for this set, or shift the whole plan if you feel off."
        : "Generated numbers are a starting point. −/+ adjusts this set; Plan reps −/+ shifts the whole split. Body feel wins.",
    [lighterDay],
  );

  function toggleLighterDay() {
    setLighterDay((on) => {
      const next = !on;
      setExercises((prev) => {
        refreshDraftsFromPlan(planRepBias, exerciseRepBias, next, prev);
        return prev;
      });
      return next;
    });
  }

  function changePlanRepBias(next: number) {
    const clamped = Math.max(-8, Math.min(8, next));
    setPlanRepBias(clamped);
    refreshDraftsFromPlan(clamped, exerciseRepBias, lighterDay, exercises);
  }

  function changeExerciseRepBias(workoutExerciseId: string, next: number) {
    const clamped = Math.max(-8, Math.min(8, next));
    const merged = { ...exerciseRepBias, [workoutExerciseId]: clamped };
    setExerciseRepBias(merged);
    refreshDraftsFromPlan(planRepBias, merged, lighterDay, exercises);
  }

  function bumpDraft(
    workoutExerciseId: string,
    field: "weight" | "reps",
    value: string,
  ) {
    setDrafts((prev) => ({
      ...prev,
      [workoutExerciseId]: {
        ...(prev[workoutExerciseId] ?? { weight: "", reps: "" }),
        [field]: value,
      },
    }));
  }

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

      const newSet: SetRow = {
        id: data.setId,
        setNumber: data.setNumber,
        weight: data.weight,
        reps: data.reps,
        weightUnit: "lb",
        weightKind: "external",
      };

      setExercises((prev) => {
        const updated = prev.map((ex) =>
          ex.workoutExerciseId !== workoutExerciseId ? ex : { ...ex, sets: [...ex.sets, newSet] },
        );
        const block = updated.find((e) => e.workoutExerciseId === workoutExerciseId)!;
        const bias = totalBias(workoutExerciseId);
        const adapted = draftFromSuggestion(block, lighterDay, block.sets, bias);
        if (adapted.reason.toLowerCase().includes("lighter day detected")) {
          setLighterDay(true);
        }
        setDrafts((d) => ({
          ...d,
          [workoutExerciseId]: { weight: adapted.weight, reps: adapted.reps },
        }));
        setReasons((r) => ({ ...r, [workoutExerciseId]: adapted.reason }));
        return updated;
      });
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

  function skip() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/skip`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to skip");
        return;
      }
      router.push("/session");
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3 border-b border-[var(--line)]/70 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-xs leading-relaxed text-[var(--ink-muted)]">{hint}</p>
          <button
            type="button"
            onClick={toggleLighterDay}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              lighterDay
                ? "bg-[var(--accent)] text-white"
                : "border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
            }`}
          >
            {lighterDay ? "Lighter day on" : "Lighter day"}
          </button>
        </div>
        {active ? (
          <BiasStepper
            label="Plan reps (whole session)"
            value={planRepBias}
            onChange={changePlanRepBias}
          />
        ) : null}
      </div>

      {exercises.map((ex) => {
        const draft = drafts[ex.workoutExerciseId] ?? { weight: "", reps: "" };
        const reason = reasons[ex.workoutExerciseId] ?? ex.suggestionLabel;
        const exBias = exerciseRepBias[ex.workoutExerciseId] ?? 0;
        const bias = totalBias(ex.workoutExerciseId);
        const targetBits = [
          ex.defaultSets != null ? `${ex.defaultSets} sets` : null,
          ex.targetRepsMin != null || ex.targetRepsMax != null
            ? `${Math.max(0, (ex.targetRepsMin ?? 0) + bias)}${
                ex.targetRepsMax != null ? `-${Math.max(0, ex.targetRepsMax + bias)}` : ""
              } reps`
            : null,
        ].filter(Boolean);

        return (
          <section key={ex.workoutExerciseId} className="space-y-3 border-t border-[var(--line)] pt-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                  {ex.exerciseName}
                  {ex.variantName ? (
                    <span className="font-normal text-[var(--ink-muted)]"> · {ex.variantName}</span>
                  ) : null}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Next: {reason}
                  {targetBits.length ? ` · Target ${targetBits.join(" · ")}` : ""}
                </p>
              </div>
              {active ? (
                <BiasStepper
                  label="This move"
                  value={exBias}
                  onChange={(n) => changeExerciseRepBias(ex.workoutExerciseId, n)}
                />
              ) : null}
            </div>

            {ex.sets.length > 0 ? (
              <ul className="space-y-1 text-sm tabular-nums text-[var(--ink)]">
                {ex.sets.map((s) => (
                  <li key={s.id}>
                    Set {s.setNumber}:{" "}
                    {s.weight != null
                      ? `${s.weight}${s.weightUnit === "lb" || s.weightUnit === "kg" ? s.weightUnit : ""}`
                      : "BW"}{" "}
                    × {s.reps ?? "—"}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--ink-muted)]">No sets yet.</p>
            )}

            {active ? (
              <div className="flex flex-wrap items-end gap-4">
                <Stepper
                  label="Weight"
                  value={draft.weight}
                  onChange={(v) => bumpDraft(ex.workoutExerciseId, "weight", v)}
                  step={2.5}
                  min={0}
                  emptyAs={0}
                  wide
                />
                <Stepper
                  label="Reps"
                  value={draft.reps}
                  onChange={(v) => bumpDraft(ex.workoutExerciseId, "reps", v)}
                  step={1}
                  min={0}
                  emptyAs={biasedDefaultReps(ex, bias)}
                />
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => logSet(ex.workoutExerciseId)}
                  className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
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
          <button
            type="button"
            disabled={pending}
            onClick={skip}
            className="rounded-md px-4 py-2.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-60"
          >
            Skip session
          </button>
        </div>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">This session is closed ({status.replace(/_/g, " ")}).</p>
      )}
    </div>
  );
}

function biasedDefaultReps(ex: ExerciseBlock, bias: number): number {
  if (ex.suggestionReps != null) return Math.max(0, ex.suggestionReps + bias);
  if (ex.targetRepsMin != null && ex.targetRepsMax != null) {
    return Math.max(0, Math.round((ex.targetRepsMin + ex.targetRepsMax) / 2) + bias);
  }
  return Math.max(0, 8 + bias);
}
