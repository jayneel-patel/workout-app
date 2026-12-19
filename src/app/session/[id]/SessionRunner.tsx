"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  applyLighterDayToOpening,
  suggestNextSet,
} from "@/lib/sessions/adaptSets";
import { SKIP_REASONS } from "@/lib/sessions/skipReasons";
import { computeWeightedReps } from "@/lib/sessions/weightedReps";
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
  supersetGroupId: string | null;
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
type NextMovement = { exerciseId: string; exerciseName: string; muscleGroup: string | null; reason: string };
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
  supersetGroupId?: string | null;
  suggestion: { label: string; weight: number | null; reps: number | null };
}): ExerciseBlock {
  return {
    workoutExerciseId: data.workoutExerciseId,
    exerciseId: data.exerciseId,
    exerciseName: data.exerciseName,
    variantId: data.variantId,
    variantName: data.variantName,
    variants: [],
    supersetGroupId: data.supersetGroupId ?? null,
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

function parseOptionalNumber(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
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

  // Superset inline picker state
  const [supersetAnchorId, setSupersetAnchorId] = useState<string | null>(null);
  const [supersetCatalogId, setSupersetCatalogId] = useState(catalog[0]?.id ?? "");

  // "Suggest next movement" state
  const [nextSuggestions, setNextSuggestions] = useState<NextMovement[] | null>(null);
  const [loadingNext, setLoadingNext] = useState(false);

  // Touch + mouse drag-to-reorder state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const dragChangedRef = useRef(false);
  const exercisesRef = useRef(exercises);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());

  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const active = status === "in_progress" || status === "planned";

  useEffect(() => {
    exercisesRef.current = exercises;
  }, [exercises]);

  useEffect(() => {
    return () => {
      for (const t of Object.values(saveTimers.current)) clearTimeout(t);
    };
  }, []);

  // Count how many exercises belong to each superset group so lone ids never render as supersets
  const supersetGroupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ex of exercises) {
      if (ex.supersetGroupId) {
        counts.set(ex.supersetGroupId, (counts.get(ex.supersetGroupId) ?? 0) + 1);
      }
    }
    return counts;
  }, [exercises]);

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

  function adoptExercise(block: ExerciseBlock, supersetAnchor?: string | null) {
    setExercises((prev) => {
      if (!supersetAnchor || !block.supersetGroupId) {
        return [...prev, block];
      }
      const groupId = block.supersetGroupId;
      const tagged = prev.map((ex) =>
        ex.workoutExerciseId === supersetAnchor ? { ...ex, supersetGroupId: groupId } : ex,
      );
      let insertAfterIdx = tagged.findIndex((ex) => ex.workoutExerciseId === supersetAnchor);
      if (insertAfterIdx < 0) return [...tagged, block];
      for (let i = insertAfterIdx + 1; i < tagged.length; i++) {
        if (tagged[i]!.supersetGroupId === groupId) insertAfterIdx = i;
        else break;
      }
      return [
        ...tagged.slice(0, insertAfterIdx + 1),
        block,
        ...tagged.slice(insertAfterIdx + 1),
      ];
    });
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
        : "Tap weight or reps to adjust. Drag ⋮⋮ to reorder.",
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
      setExercises((prev) => {
        const removed = prev.find((ex) => ex.workoutExerciseId === workoutExerciseId);
        const remaining = prev.filter((ex) => ex.workoutExerciseId !== workoutExerciseId);
        if (!removed?.supersetGroupId) return remaining;
        const leftInGroup = remaining.filter((ex) => ex.supersetGroupId === removed.supersetGroupId);
        if (leftInGroup.length <= 1) {
          return remaining.map((ex) =>
            ex.supersetGroupId === removed.supersetGroupId
              ? { ...ex, supersetGroupId: null }
              : ex,
          );
        }
        return remaining;
      });
      setSkipTarget(null);
      setSubstitutes(data.substitutes ?? []);
      router.refresh();
    });
  }

  function addExercise(exerciseId: string, supersetWithWorkoutExerciseId?: string | null) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/exercises`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId,
          supersetWithWorkoutExerciseId: supersetWithWorkoutExerciseId ?? null,
        }),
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
      adoptExercise({ ...blockFromAddResponse(data), variants }, supersetWithWorkoutExerciseId);
      setSubstitutes(null);
      setSupersetAnchorId(null);
      setNextSuggestions((prev) =>
        prev ? prev.filter((s) => s.exerciseId !== exerciseId) : prev,
      );
      router.refresh();
    });
  }

  function pairExistingSuperset(anchorId: string, targetWorkoutExerciseId: string) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(
        `/api/sessions/${workoutId}/exercises/${targetWorkoutExerciseId}/superset`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pairWithWorkoutExerciseId: anchorId }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t pair superset");
        return;
      }
      const groupId: string | null = data.supersetGroupId ?? null;
      const orderedIds: string[] = Array.isArray(data.orderedIds) ? data.orderedIds : [];
      setExercises((prev) => {
        const byId = new Map(
          prev.map((ex) => {
            if (
              ex.workoutExerciseId === anchorId ||
              ex.workoutExerciseId === targetWorkoutExerciseId
            ) {
              return [ex.workoutExerciseId, { ...ex, supersetGroupId: groupId }] as const;
            }
            return [ex.workoutExerciseId, ex] as const;
          }),
        );
        if (orderedIds.length === prev.length) {
          return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
        }
        return [...byId.values()];
      });
      setSupersetAnchorId(null);
      router.refresh();
    });
  }

  function unlinkSuperset(workoutExerciseId: string) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/exercises/${workoutExerciseId}/superset`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairWithWorkoutExerciseId: null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t unlink superset");
        return;
      }
      setExercises((prev) => {
        const target = prev.find((ex) => ex.workoutExerciseId === workoutExerciseId);
        const oldGroup = target?.supersetGroupId ?? null;
        const cleared = prev.map((ex) =>
          ex.workoutExerciseId === workoutExerciseId ? { ...ex, supersetGroupId: null } : ex,
        );
        if (!oldGroup) return cleared;
        const left = cleared.filter((ex) => ex.supersetGroupId === oldGroup);
        if (left.length <= 1) {
          return cleared.map((ex) =>
            ex.supersetGroupId === oldGroup ? { ...ex, supersetGroupId: null } : ex,
          );
        }
        return cleared;
      });
      router.refresh();
    });
  }

  async function persistOrder(orderedIds: string[]) {
    try {
      const res = await fetch(`/api/sessions/${workoutId}/exercises/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Couldn’t save exercise order");
      } else {
        router.refresh();
      }
    } catch {
      setError("Couldn’t save exercise order");
    }
  }

  function handleDragStart(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (!active || pending) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingIdRef.current = id;
    dragChangedRef.current = false;
    setDraggingId(id);
  }

  function handleDragMove(e: React.PointerEvent<HTMLButtonElement>) {
    const activeDrag = draggingIdRef.current;
    if (!activeDrag) return;
    const pointerY = e.clientY;
    const current = exercisesRef.current;
    const fromIdx = current.findIndex((ex) => ex.workoutExerciseId === activeDrag);
    if (fromIdx < 0) return;

    for (let i = 0; i < current.length; i++) {
      if (i === fromIdx) continue;
      const el = sectionRefs.current.get(current[i]!.workoutExerciseId);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      if ((i < fromIdx && pointerY < mid) || (i > fromIdx && pointerY > mid)) {
        const reordered = [...current];
        const [moved] = reordered.splice(fromIdx, 1);
        reordered.splice(i, 0, moved!);
        exercisesRef.current = reordered;
        dragChangedRef.current = true;
        setExercises(reordered);
        break;
      }
    }
  }

  function handleDragEnd(e: React.PointerEvent<HTMLButtonElement>) {
    if (!draggingIdRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    draggingIdRef.current = null;
    setDraggingId(null);
    if (dragChangedRef.current) {
      dragChangedRef.current = false;
      void persistOrder(exercisesRef.current.map((ex) => ex.workoutExerciseId));
    }
  }

  async function fetchNextMovementSuggestions() {
    setError(null);
    setLoadingNext(true);
    try {
      const res = await fetch(`/api/sessions/${workoutId}/suggest-next`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t suggest next movement");
        return;
      }
      setNextSuggestions(data.suggestions ?? []);
    } catch {
      setError("Couldn’t suggest next movement");
    } finally {
      setLoadingNext(false);
    }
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

      {exercises.map((ex, idx) => {
        const draft = drafts[ex.workoutExerciseId] ?? { weight: "", reps: "" };
        const reason = reasons[ex.workoutExerciseId] ?? ex.suggestionLabel;
        const isSkipping = skipTarget === ex.workoutExerciseId;
        const isPickingSuperset = supersetAnchorId === ex.workoutExerciseId;
        const weightUnit = ex.sets[0] ? unitSuffix(ex.sets[0].weightUnit) : undefined;

        const inSuperset =
          !!ex.supersetGroupId && (supersetGroupCounts.get(ex.supersetGroupId) ?? 0) >= 2;
        const prevGroup = idx > 0 ? exercises[idx - 1]!.supersetGroupId : null;
        const isSupersetStart = inSuperset && ex.supersetGroupId !== prevGroup;
        const isDragging = draggingId === ex.workoutExerciseId;

        // Live weighted reps calculation from current edited set values
        const liveSets = ex.sets.map((s) => {
          const edit = setEdits[s.id];
          return {
            weight: edit ? parseOptionalNumber(edit.weight) : s.weight,
            reps: edit ? parseOptionalNumber(edit.reps) : s.reps,
          };
        });
        const repSummary = computeWeightedReps(liveSets, ex.suggestionWeight);

        // Other active exercises in this workout available to pair into this superset
        const pairableExisting = exercises.filter(
          (other) =>
            other.workoutExerciseId !== ex.workoutExerciseId &&
            (!ex.supersetGroupId || other.supersetGroupId !== ex.supersetGroupId),
        );

        return (
          <section
            key={ex.workoutExerciseId}
            ref={(el) => {
              if (el) sectionRefs.current.set(ex.workoutExerciseId, el);
              else sectionRefs.current.delete(ex.workoutExerciseId);
            }}
            className={`space-y-2.5 border-t border-[var(--line)] pt-4 transition ${
              inSuperset
                ? "border-l-[3px] border-l-[var(--accent)] pl-3"
                : ""
            } ${
              isDragging
                ? "rounded-[var(--radius)] bg-[var(--accent-soft)]/25 px-2 pb-3 ring-1 ring-[var(--accent)]"
                : ""
            }`}
          >
            {inSuperset ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                  {isSupersetStart ? "Superset" : "Superset · paired"}
                </span>
                {active ? (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => unlinkSuperset(ex.workoutExerciseId)}
                    className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-50"
                  >
                    Unlink
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {active && exercises.length > 1 ? (
                <button
                  type="button"
                  aria-label={`Drag to reorder ${ex.exerciseName}`}
                  onPointerDown={(e) => handleDragStart(e, ex.workoutExerciseId)}
                  onPointerMove={handleDragMove}
                  onPointerUp={handleDragEnd}
                  onPointerCancel={handleDragEnd}
                  className="flex h-9 w-7 shrink-0 touch-none select-none cursor-grab items-center justify-center rounded-md text-base leading-none text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink)] active:cursor-grabbing"
                >
                  ⋮⋮
                </button>
              ) : null}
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

            {!isSkipping && ex.sets.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-medium text-[var(--accent)]">
                  {repSummary.weightedTotal} weighted reps
                </span>
                {repSummary.weightedTotal !== repSummary.rawTotal ? (
                  <span className="text-[var(--ink-muted)]">{repSummary.rawTotal} actual</span>
                ) : null}
              </div>
            ) : null}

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
                  <span className="sr-only">Actions</span>
                </div>
                <ul>
                  {ex.sets.map((s, setIdx) => {
                    const edit = setEdits[s.id] ?? {
                      weight: s.weight != null ? String(s.weight) : "",
                      reps: s.reps != null ? String(s.reps) : "",
                    };
                    const st = setStatus[s.id];
                    const detail = repSummary.perSet[setIdx];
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
                        <div className="flex flex-col leading-tight">
                          <span className="text-sm tabular-nums text-[var(--ink-muted)]">{s.setNumber}</span>
                          {detail && detail.scale !== 1 ? (
                            <span className="text-[9px] tabular-nums text-[var(--accent)]">
                              {detail.scale}×
                            </span>
                          ) : null}
                        </div>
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
                <div className="ml-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      if (isPickingSuperset) {
                        setSupersetAnchorId(null);
                      } else {
                        setSupersetAnchorId(ex.workoutExerciseId);
                        if (!supersetCatalogId && catalog[0]) setSupersetCatalogId(catalog[0].id);
                      }
                    }}
                    className="h-9 rounded-lg border border-[var(--line)] px-2.5 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)] disabled:opacity-60"
                  >
                    + Superset
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => logSet(ex.workoutExerciseId)}
                    className="h-9 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
                  >
                    Add set
                  </button>
                </div>
              </div>
            ) : null}

            {active && isPickingSuperset ? (
              <div className="surface-quiet space-y-3 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--accent)]">
                    Superset with {ex.exerciseName}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSupersetAnchorId(null)}
                    className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    Cancel
                  </button>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <select
                    value={supersetCatalogId}
                    onChange={(e) => setSupersetCatalogId(e.target.value)}
                    aria-label="Choose superset exercise"
                    className="h-9 flex-1 rounded-lg border border-[var(--line)] bg-[var(--control)] px-2.5 text-sm text-[var(--ink)]"
                  >
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={pending || !supersetCatalogId}
                    onClick={() => addExercise(supersetCatalogId, ex.workoutExerciseId)}
                    className="btn-primary !min-h-0 h-9 px-3 text-xs disabled:opacity-60"
                  >
                    Add &amp; pair
                  </button>
                </div>
                {pairableExisting.length > 0 ? (
                  <div className="space-y-1.5 border-t border-[var(--line)]/60 pt-2">
                    <p className="text-[11px] text-[var(--ink-muted)]">Or pair with a move already in this workout:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {pairableExisting.map((other) => (
                        <button
                          key={other.workoutExerciseId}
                          type="button"
                          disabled={pending}
                          onClick={() => pairExistingSuperset(ex.workoutExerciseId, other.workoutExerciseId)}
                          className="h-8 rounded-lg border border-[var(--line)] px-2.5 text-xs text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-50"
                        >
                          {other.exerciseName}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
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

      {nextSuggestions ? (
        <div className="surface space-y-2 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-[var(--ink)]">Suggested next movements</p>
            <button
              type="button"
              onClick={() => setNextSuggestions(null)}
              className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Dismiss
            </button>
          </div>
          {nextSuggestions.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)]">No extra movement suggestions right now.</p>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {nextSuggestions.map((s) => (
                <li key={s.exerciseId} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--ink)]">{s.exerciseName}</p>
                    <p className="text-xs text-[var(--ink-muted)]">{s.reason}</p>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => addExercise(s.exerciseId)}
                    className="h-8 shrink-0 rounded-lg border border-[var(--line)] px-3 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-60"
                  >
                    Add
                  </button>
                </li>
              ))}
            </ul>
          )}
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
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending || !addExerciseId}
              onClick={() => addExercise(addExerciseId)}
              className="btn-secondary !min-h-0 flex-1 sm:flex-none disabled:opacity-60"
            >
              Add move
            </button>
            <button
              type="button"
              disabled={pending || loadingNext}
              onClick={() => void fetchNextMovementSuggestions()}
              className="btn-secondary !min-h-0 flex-1 sm:flex-none disabled:opacity-60"
            >
              {loadingNext ? "Thinking…" : "Suggest next"}
            </button>
          </div>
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
