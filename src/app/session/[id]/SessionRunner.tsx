"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  applyLighterDayToOpening,
  suggestNextSet,
} from "@/lib/sessions/adaptSets";
import { SKIP_REASONS } from "@/lib/sessions/skipReasons";
import { InlineStepper } from "./Stepper";

type SetRow = {
  id: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  weightUnit: string;
  weightKind: string;
};

type VariantOpt = { id: string; name: string };

type ExerciseBlock = {
  workoutExerciseId: string;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  variants: VariantOpt[];
  defaultSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  suggestionLabel: string;
  suggestionWeight: number | null;
  suggestionReps: number | null;
  sets: SetRow[];
};

type CatalogExercise = { id: string; name: string; uses: number };
type Substitute = { exerciseId: string; exerciseName: string; uses: number; muscleGroup: string | null };
type EditPair = { weight: string; reps: string };

function draftFromSuggestion(
  ex: ExerciseBlock,
  lighterDay: boolean,
  logged: SetRow[],
): { weight: string; reps: string; reason: string } {
  const openingWeight = applyLighterDayToOpening(ex.suggestionWeight, lighterDay && logged.length === 0);

  const next = suggestNextSet({
    openingWeight: ex.suggestionWeight,
    openingReps: ex.suggestionReps,
    targetRepsMin: ex.targetRepsMin,
    targetRepsMax: ex.targetRepsMax,
    lighterDay,
    logged: logged.map((s) => ({
      weight: s.weight,
      reps: s.reps,
      setNumber: s.setNumber,
    })),
  });

  if (logged.length === 0) {
    return {
      weight: openingWeight != null ? String(openingWeight) : "",
      reps: ex.suggestionReps != null ? String(ex.suggestionReps) : "",
      reason: lighterDay ? "Lighter day — scaled from last session" : ex.suggestionLabel,
    };
  }

  return {
    weight: next.weight != null ? String(next.weight) : "",
    reps: next.reps != null ? String(next.reps) : "",
    reason: next.reason,
  };
}

function blockFromAddResponse(data: {
  workoutExerciseId: string;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  suggestion: { label: string; weight: number | null; reps: number | null };
}): ExerciseBlock {
  return {
    workoutExerciseId: data.workoutExerciseId,
    exerciseId: data.exerciseId,
    exerciseName: data.exerciseName,
    variantId: data.variantId,
    variantName: data.variantName,
    variants: [],
    defaultSets: null,
    targetRepsMin: null,
    targetRepsMax: null,
    suggestionLabel: data.suggestion.label,
    suggestionWeight: data.suggestion.weight,
    suggestionReps: data.suggestion.reps,
    sets: [],
  };
}

function editsFromExercises(list: ExerciseBlock[]): Record<string, EditPair> {
  const init: Record<string, EditPair> = {};
  for (const ex of list) {
    for (const s of ex.sets) {
      init[s.id] = {
        weight: s.weight != null ? String(s.weight) : "",
        reps: s.reps != null ? String(s.reps) : "",
      };
    }
  }
  return init;
}

function unitSuffix(unit: string): string | undefined {
  return unit === "kg" ? "kg" : undefined;
}

export function SessionRunner({
  workoutId,
  status,
  exercises: initial,
  catalog: catalogProp,
}: {
  workoutId: string;
  status: string;
  exercises: ExerciseBlock[];
  catalog?: CatalogExercise[];
}) {
  const catalog = catalogProp ?? [];
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exercises, setExercises] = useState(initial);
  const [lighterDay, setLighterDay] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const ex of initial) init[ex.workoutExerciseId] = ex.suggestionLabel;
    return init;
  });
  const [drafts, setDrafts] = useState<Record<string, EditPair>>(() => {
    const init: Record<string, EditPair> = {};
    for (const ex of initial) {
      const d = draftFromSuggestion(ex, false, ex.sets);
      init[ex.workoutExerciseId] = { weight: d.weight, reps: d.reps };
    }
    return init;
  });
  const [setEdits, setSetEdits] = useState<Record<string, EditPair>>(() => editsFromExercises(initial));
  const [setStatus, setSetStatus] = useState<Record<string, "saving" | "saved" | "error">>({});
  const [error, setError] = useState<string | null>(null);
  const [skipTarget, setSkipTarget] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState<string>(SKIP_REASONS[0].id);
  const [substitutes, setSubstitutes] = useState<Substitute[] | null>(null);
  const [addExerciseId, setAddExerciseId] = useState(catalog[0]?.id ?? "");
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const active = status === "in_progress" || status === "planned";

  useEffect(() => {
    return () => {
      for (const t of Object.values(saveTimers.current)) clearTimeout(t);
    };
  }, []);

  function refreshDrafts(nextLighter: boolean, current: ExerciseBlock[]) {
    const nextDrafts: Record<string, EditPair> = {};
    const nextReasons: Record<string, string> = {};
    for (const ex of current) {
      const d = draftFromSuggestion(ex, nextLighter, ex.sets);
      nextDrafts[ex.workoutExerciseId] = { weight: d.weight, reps: d.reps };
      nextReasons[ex.workoutExerciseId] = d.reason;
    }
    setDrafts(nextDrafts);
    setReasons(nextReasons);
  }

  function adoptExercise(block: ExerciseBlock) {
    setExercises((prev) => [...prev, block]);
    const d = draftFromSuggestion(block, lighterDay, []);
    setDrafts((prev) => ({
      ...prev,
      [block.workoutExerciseId]: { weight: d.weight, reps: d.reps },
    }));
    setReasons((prev) => ({ ...prev, [block.workoutExerciseId]: d.reason }));
  }

  const hint = useMemo(
    () =>
      lighterDay
        ? "Lighter day on — new-set suggestions are scaled down."
        : "Tap weight or reps to adjust. Changes save automatically.",
    [lighterDay],
  );

  function toggleLighterDay() {
    setLighterDay((on) => {
      const next = !on;
      setExercises((prev) => {
        refreshDrafts(next, prev);
        return prev;
      });
      return next;
    });
  }

  function bumpDraft(workoutExerciseId: string, field: "weight" | "reps", value: string) {
    setDrafts((prev) => ({
      ...prev,
      [workoutExerciseId]: {
        ...(prev[workoutExerciseId] ?? { weight: "", reps: "" }),
        [field]: value,
      },
    }));
  }

  function bumpSetEdit(setId: string, field: "weight" | "reps", value: string) {
    setSetEdits((prev) => {
      const next = {
        ...prev,
        [setId]: {
          ...(prev[setId] ?? { weight: "", reps: "" }),
          [field]: value,
        },
      };
      const pair = next[setId]!;
      if (saveTimers.current[setId]) clearTimeout(saveTimers.current[setId]);
      saveTimers.current[setId] = setTimeout(() => {
        void persistSet(setId, pair.weight, pair.reps);
      }, 400);
      return next;
    });
  }

  async function persistSet(setId: string, weight: string, reps: string) {
    setSetStatus((s) => ({ ...s, [setId]: "saving" }));
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${workoutId}/sets/${setId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weight: weight === "" ? null : Number(weight),
          reps: reps === "" ? null : Number(reps),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSetStatus((s) => ({ ...s, [setId]: "error" }));
        setError(data.error ?? "Couldn’t update set");
        return;
      }
      setExercises((prev) =>
        prev.map((ex) => ({
          ...ex,
          sets: ex.sets.map((s) =>
            s.id !== setId ? s : { ...s, weight: data.weight, reps: data.reps },
          ),
        })),
      );
      setSetStatus((s) => ({ ...s, [setId]: "saved" }));
      window.setTimeout(() => {
        setSetStatus((s) => {
          if (s[setId] !== "saved") return s;
          const { [setId]: _, ...rest } = s;
          return rest;
        });
      }, 900);
    } catch {
      setSetStatus((s) => ({ ...s, [setId]: "error" }));
      setError("Couldn’t update set");
    }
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
        const adapted = draftFromSuggestion(block, lighterDay, block.sets);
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
      setSetEdits((prev) => ({
        ...prev,
        [newSet.id]: {
          weight: newSet.weight != null ? String(newSet.weight) : "",
          reps: newSet.reps != null ? String(newSet.reps) : "",
        },
      }));
      router.refresh();
    });
  }

  function confirmSkip(workoutExerciseId: string) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/exercises/${workoutExerciseId}/skip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: skipReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn’t remove that move");
        return;
      }
      setExercises((prev) => prev.filter((ex) => ex.workoutExerciseId !== workoutExerciseId));
      setSkipTarget(null);
      setSubstitutes(data.substitutes ?? []);
      router.refresh();
    });
  }

  function addExercise(exerciseId: string) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/exercises`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exerciseId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn’t add that move");
        return;
      }
      let variants: VariantOpt[] = [];
      try {
        const vr = await fetch(`/api/exercises/${data.exerciseId}/variants`);
        if (vr.ok) {
          const vdata = await vr.json();
          variants = vdata.variants ?? [];
        }
      } catch {
        /* optional */
      }
      adoptExercise({ ...blockFromAddResponse(data), variants });
      setSubstitutes(null);
      router.refresh();
    });
  }

  function changeVariant(workoutExerciseId: string, variantId: string) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/exercises/${workoutExerciseId}/variant`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId: variantId || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Couldn’t update setup");
        return;
      }
      setExercises((prev) =>
        prev.map((ex) =>
          ex.workoutExerciseId !== workoutExerciseId
            ? ex
            : {
                ...ex,
                variantId: data.variantId,
                variantName: data.variantName,
              },
        ),
      );
      router.refresh();
    });
  }

  function deleteSet(workoutExerciseId: string, setId: string) {
    if (saveTimers.current[setId]) {
      clearTimeout(saveTimers.current[setId]);
      delete saveTimers.current[setId];
    }
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/sets/${setId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t remove set");
        return;
      }

      setExercises((prev) => {
        const updated = prev.map((ex) => {
          if (ex.workoutExerciseId !== workoutExerciseId) return ex;
          const remaining = ex.sets
            .filter((s) => s.id !== setId)
            .map((s, idx) => ({ ...s, setNumber: idx + 1 }));
          return { ...ex, sets: remaining };
        });
        const block = updated.find((e) => e.workoutExerciseId === workoutExerciseId);
        if (block) {
          const adapted = draftFromSuggestion(block, lighterDay, block.sets);
          setDrafts((d) => ({
            ...d,
            [workoutExerciseId]: { weight: adapted.weight, reps: adapted.reps },
          }));
          setReasons((r) => ({ ...r, [workoutExerciseId]: adapted.reason }));
        }
        return updated;
      });
      setSetEdits((prev) => {
        const { [setId]: _, ...rest } = prev;
        return rest;
      });
      setSetStatus((prev) => {
        const { [setId]: _, ...rest } = prev;
        return rest;
      });
      router.refresh();
    });
  }

  function complete() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to publish");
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--ink-muted)]">{hint}</p>
        <button
          type="button"
          onClick={toggleLighterDay}
          className={`inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium transition ${
            lighterDay
              ? "bg-[var(--accent)] text-[var(--on-accent)]"
              : "border border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
          }`}
        >
          {lighterDay ? "Lighter day on" : "Lighter day"}
        </button>
      </div>

      {exercises.map((ex) => {
        const draft = drafts[ex.workoutExerciseId] ?? { weight: "", reps: "" };
        const reason = reasons[ex.workoutExerciseId] ?? ex.suggestionLabel;
        const isSkipping = skipTarget === ex.workoutExerciseId;
        const weightUnit = ex.sets[0] ? unitSuffix(ex.sets[0].weightUnit) : undefined;

        return (
          <section key={ex.workoutExerciseId} className="space-y-2.5 border-t border-[var(--line)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 flex-1 font-[family-name:var(--font-sora)] text-base font-semibold text-[var(--ink)] sm:text-lg">
                {ex.exerciseName}
              </h2>
              {active ? (
                <>
                  <select
                    value={ex.variantId ?? ""}
                    disabled={pending}
                    aria-label={`${ex.exerciseName} setup`}
                    onChange={(e) => changeVariant(ex.workoutExerciseId, e.target.value)}
                    className="h-9 max-w-[12rem] rounded-lg border border-[var(--line)] bg-[var(--control)] px-2 text-sm text-[var(--ink)]"
                  >
                    <option value="">Any setup</option>
                    {ex.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setSkipTarget(ex.workoutExerciseId);
                      setSkipReason(SKIP_REASONS[0].id);
                      setSubstitutes(null);
                    }}
                    className="h-9 px-2 text-sm text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-60"
                  >
                    Remove
                  </button>
                </>
              ) : ex.variantName ? (
                <span className="text-sm text-[var(--ink-muted)]">{ex.variantName}</span>
              ) : null}
            </div>

            {!isSkipping && ex.sets.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">Suggested next: {reason}</p>
            ) : null}

            {isSkipping ? (
              <div className="surface-quiet space-y-2.5 p-3">
                <p className="text-sm text-[var(--ink)]">Why remove it?</p>
                <div className="flex flex-wrap gap-1.5">
                  {SKIP_REASONS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSkipReason(r.id)}
                      className={`h-8 rounded-lg px-2.5 text-xs ${
                        skipReason === r.id
                          ? "bg-[var(--accent)] text-[var(--on-accent)]"
                          : "border border-[var(--line)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => confirmSkip(ex.workoutExerciseId)}
                    className="btn-primary !min-h-0 !px-3 !py-2 text-sm disabled:opacity-60"
                  >
                    Remove
                  </button>
                  <button type="button" onClick={() => setSkipTarget(null)} className="btn-secondary !min-h-0 !px-3 !py-2 text-sm">
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {!isSkipping && ex.sets.length > 0 ? (
              <div className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)]">
                <div className="grid grid-cols-[2rem_1fr_auto_1fr_2.5rem] items-center gap-1 border-b border-[var(--line)] px-2 py-1.5 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)] sm:grid-cols-[2.5rem_1fr_auto_1fr_3rem] sm:px-3">
                  <span>#</span>
                  <span>Weight</span>
                  <span className="text-center">×</span>
                  <span>Reps</span>
                  <span className="sr-only">Status</span>
                </div>
                <ul>
                  {ex.sets.map((s) => {
                    const edit = setEdits[s.id] ?? {
                      weight: s.weight != null ? String(s.weight) : "",
                      reps: s.reps != null ? String(s.reps) : "",
                    };
                    const st = setStatus[s.id];
                    if (!active) {
                      return (
                        <li
                          key={s.id}
                          className="grid grid-cols-[2rem_1fr] gap-2 border-t border-[var(--line)] px-2 py-2 text-sm tabular-nums text-[var(--ink)] first:border-t-0 sm:px-3"
                        >
                          <span className="text-[var(--ink-muted)]">{s.setNumber}</span>
                          <span>
                            {s.weight != null
                              ? `${s.weight}${unitSuffix(s.weightUnit) ?? ""}`
                              : "BW"}{" "}
                            × {s.reps ?? "—"}
                          </span>
                        </li>
                      );
                    }
                    return (
                      <li
                        key={s.id}
                        className="grid grid-cols-[2rem_1fr_auto_1fr_2.5rem] items-center gap-1 border-t border-[var(--line)] px-2 py-1.5 first:border-t-0 sm:grid-cols-[2.5rem_1fr_auto_1fr_3rem] sm:px-3"
                      >
                        <span className="text-sm tabular-nums text-[var(--ink-muted)]">{s.setNumber}</span>
                        <InlineStepper
                          label={`Set ${s.setNumber} weight`}
                          value={edit.weight}
                          onChange={(v) => bumpSetEdit(s.id, "weight", v)}
                          step={2.5}
                          min={0}
                          emptyAs={0}
                          wide
                          unit={weightUnit}
                        />
                        <span className="px-0.5 text-sm text-[var(--ink-muted)]">×</span>
                        <InlineStepper
                          label={`Set ${s.setNumber} reps`}
                          value={edit.reps}
                          onChange={(v) => bumpSetEdit(s.id, "reps", v)}
                          step={1}
                          min={0}
                          emptyAs={0}
                        />
                        <div className="flex items-center justify-end">
                          {st ? (
                            <span
                              className={`w-7 text-center text-[10px] tabular-nums ${
                                st === "saving"
                                  ? "text-[var(--ink-muted)]"
                                  : st === "saved"
                                    ? "text-[var(--accent)]"
                                    : "text-[var(--danger)]"
                              }`}
                              aria-live="polite"
                            >
                              {st === "saving" ? "…" : st === "saved" ? "✓" : "!"}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={pending}
                              aria-label={`Remove set ${s.setNumber}`}
                              onClick={() => deleteSet(ex.workoutExerciseId, s.id)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-sm text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-50"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {!isSkipping && ex.sets.length === 0 && !active ? (
              <p className="text-sm text-[var(--ink-muted)]">No sets yet.</p>
            ) : null}

            {active && !isSkipping ? (
              <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-dashed border-[var(--line)] bg-[color-mix(in_srgb,var(--bg-elevated)_70%,transparent)] px-2 py-2 sm:px-3">
                <span className="text-xs font-medium uppercase tracking-wide text-[var(--ink-muted)]">
                  New
                </span>
                <InlineStepper
                  label="New set weight"
                  value={draft.weight}
                  onChange={(v) => bumpDraft(ex.workoutExerciseId, "weight", v)}
                  step={2.5}
                  min={0}
                  emptyAs={0}
                  wide
                  unit={weightUnit}
                />
                <span className="text-sm text-[var(--ink-muted)]">×</span>
                <InlineStepper
                  label="New set reps"
                  value={draft.reps}
                  onChange={(v) => bumpDraft(ex.workoutExerciseId, "reps", v)}
                  step={1}
                  min={0}
                  emptyAs={defaultReps(ex)}
                />
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => logSet(ex.workoutExerciseId)}
                  className="ml-auto h-9 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
                >
                  Add set
                </button>
              </div>
            ) : null}
          </section>
        );
      })}

      {substitutes && substitutes.length > 0 ? (
        <div className="surface space-y-2 p-3">
          <p className="text-sm font-medium text-[var(--ink)]">Try instead?</p>
          <ul className="divide-y divide-[var(--line)]">
            {substitutes.map((s) => (
              <li key={s.exerciseId} className="flex items-center justify-between gap-2 py-2">
                <span className="text-sm text-[var(--ink)]">{s.exerciseName}</span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => addExercise(s.exerciseId)}
                  className="h-8 rounded-lg border border-[var(--line)] px-2.5 text-sm disabled:opacity-60"
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setSubstitutes(null)}
            className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {active ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <select
            value={addExerciseId}
            onChange={(e) => setAddExerciseId(e.target.value)}
            className="h-10 flex-1 rounded-lg border border-[var(--line)] bg-[var(--control)] px-3 text-sm text-[var(--ink)]"
          >
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={pending || !addExerciseId}
            onClick={() => addExercise(addExerciseId)}
            className="btn-secondary !min-h-0 disabled:opacity-60"
          >
            Add move
          </button>
        </div>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      {active ? (
        <div className="flex flex-col gap-2 border-t border-[var(--line)] pt-5 sm:flex-row sm:flex-wrap sm:items-center">
          <button
            type="button"
            disabled={pending}
            onClick={() => complete()}
            className="btn-primary disabled:opacity-60 sm:min-w-[9rem]"
          >
            Publish
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={skip}
            className="h-10 px-3 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-60"
          >
            Discard draft
          </button>
        </div>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">This workout is published.</p>
      )}
    </div>
  );
}

function defaultReps(ex: ExerciseBlock): number {
  if (ex.suggestionReps != null) return Math.max(0, ex.suggestionReps);
  if (ex.targetRepsMin != null && ex.targetRepsMax != null) {
    return Math.max(0, Math.round((ex.targetRepsMin + ex.targetRepsMax) / 2));
  }
  return 8;
}
