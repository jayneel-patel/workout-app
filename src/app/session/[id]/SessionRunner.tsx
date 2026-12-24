"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  applyLighterDayToOpening,
  suggestNextSet,
} from "@/lib/sessions/adaptSets";
import { SKIP_REASONS } from "@/lib/sessions/skipReasons";
import { computeWeightedReps } from "@/lib/sessions/weightedReps";
import {
  defaultDropWeight,
  scaleRepsForWeightChange,
  weightStepFor,
} from "@/lib/sessions/weightScaling";
import { DeleteWorkoutButton } from "@/app/workouts/[id]/DeleteWorkoutButton";
import { MovementPicker } from "@/components/MovementPicker";
import { SetupPicker } from "@/components/SetupPicker";
import { formatDay } from "@/lib/format/date";
import { InlineStepper } from "./Stepper";

type SetRow = {
  id: string;
  setNumber: number;
  segmentIndex: number;
  dropSegment: number | null;
  segmentKind: string;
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
  recentWeights: number[];
  sets: SetRow[];
};

type CatalogExercise = { id: string; name: string; uses: number; searchText?: string };
type Substitute = { exerciseId: string; exerciseName: string; uses: number; muscleGroup: string | null };
type NextMovement = { exerciseId: string; exerciseName: string; muscleGroup: string | null; reason: string };
type EditPair = { weight: string; reps: string };

function draftFromSuggestion(
  ex: ExerciseBlock,
  lighterDay: boolean,
  logged: SetRow[],
): { weight: string; reps: string; reason: string } {
  const mainSets = logged.filter((s) => s.segmentKind === "main" || s.segmentIndex === 1);
  const openingWeight = applyLighterDayToOpening(
    ex.suggestionWeight,
    lighterDay && mainSets.length === 0,
    0.85,
    undefined,
    ex.recentWeights,
  );

  const next = suggestNextSet({
    openingWeight: ex.suggestionWeight,
    openingReps: ex.suggestionReps,
    targetRepsMin: ex.targetRepsMin,
    targetRepsMax: ex.targetRepsMax,
    lighterDay,
    recentWeights: ex.recentWeights,
    logged: logged.map((s) => ({
      weight: s.weight,
      reps: s.reps,
      setNumber: s.setNumber,
      segmentKind: s.segmentKind,
    })),
  });

  if (mainSets.length === 0) {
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
  variants?: VariantOpt[];
  suggestion: {
    label: string;
    weight: number | null;
    reps: number | null;
    recentWeights?: number[];
  };
}): ExerciseBlock {
  return {
    workoutExerciseId: data.workoutExerciseId,
    exerciseId: data.exerciseId,
    exerciseName: data.exerciseName,
    variantId: data.variantId,
    variantName: data.variantName,
    variants: data.variants ?? [],
    defaultSets: null,
    targetRepsMin: null,
    targetRepsMax: null,
    suggestionLabel: data.suggestion.label,
    suggestionWeight: data.suggestion.weight,
    suggestionReps: data.suggestion.reps,
    recentWeights: data.suggestion.recentWeights ?? [],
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

/** Reference anchor (weight × reps) used to inversely scale reps when the user tweaks weight. */
function scalingAnchorFor(ex: ExerciseBlock): { weight: number | null; reps: number | null } {
  const mainSets = ex.sets.filter((s) => s.segmentKind === "main" || s.segmentIndex === 1);
  const lastMain = mainSets[mainSets.length - 1];
  if (lastMain && lastMain.weight != null && lastMain.reps != null) {
    return { weight: lastMain.weight, reps: lastMain.reps };
  }
  if (ex.suggestionWeight != null && ex.suggestionReps != null) {
    return { weight: ex.suggestionWeight, reps: ex.suggestionReps };
  }
  return { weight: null, reps: null };
}

export function SessionRunner({
  workoutId,
  status,
  editingFromStatus,
  exercises: initial,
  catalog: catalogProp,
}: {
  workoutId: string;
  status: string;
  editingFromStatus?: string | null;
  exercises: ExerciseBlock[];
  catalog?: CatalogExercise[];
}) {
  const [catalog, setCatalog] = useState(catalogProp ?? []);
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
  const [movedNotice, setMovedNotice] = useState<{ name: string; nextDate: string; sessionPath: string } | null>(
    null,
  );
  const canMoveToNextDay = status === "planned" || status === "in_progress" || Boolean(editingFromStatus);
  const [addExerciseId, setAddExerciseId] = useState(catalog[0]?.id ?? "");

  // Inline dropset composer: drops attach to one parent set, never a running drop count.
  const [dropTarget, setDropTarget] = useState<{ workoutExerciseId: string; setNumber: number } | null>(
    null,
  );
  const [dropDraft, setDropDraft] = useState<EditPair>({ weight: "", reps: "" });
  const [editingDropId, setEditingDropId] = useState<string | null>(null);
  const [draggingDropId, setDraggingDropId] = useState<string | null>(null);
  const [dropHoverHost, setDropHoverHost] = useState<string | null>(null);
  const draggingDropRef = useRef<{
    id: string;
    workoutExerciseId: string;
    fromSetNumber: number;
  } | null>(null);
  const dropHoverHostRef = useRef<string | null>(null);
  const dropDragCleanupRef = useRef<(() => void) | null>(null);
  const editingPublished = Boolean(editingFromStatus);

  // "Suggest next movement" state
  const [nextSuggestions, setNextSuggestions] = useState<NextMovement[] | null>(null);
  const [loadingNext, setLoadingNext] = useState(false);

  // Touch + mouse drag-to-reorder state (iOS Safari-safe with non-passive touchmove)
  const [reorderMode, setReorderMode] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const draggingIdRef = useRef<string | null>(null);
  const dragOriginYRef = useRef(0);
  const dragChangedRef = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);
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
      dragCleanupRef.current?.();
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
      reorderMode
        ? "Drag ⋮⋮ or tap arrows to rearrange, then tap Done."
        : lighterDay
          ? "Lighter day on — new-set suggestions are scaled down."
          : "Tap + Drop for the latest set. Move a drop onto any other set.",
    [lighterDay, reorderMode],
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

  /** Update the New-set draft; when weight changes, inversely auto-adjust reps from anchor. */
  function bumpDraft(ex: ExerciseBlock, field: "weight" | "reps", value: string) {
    setDrafts((prev) => {
      const cur = prev[ex.workoutExerciseId] ?? { weight: "", reps: "" };
      if (field === "reps") {
        return { ...prev, [ex.workoutExerciseId]: { ...cur, reps: value } };
      }
      const nextWeight = parseOptionalNumber(value);
      const anchor = scalingAnchorFor(ex);
      const scaledReps = scaleRepsForWeightChange({
        anchorWeight: anchor.weight,
        anchorReps: anchor.reps,
        nextWeight,
      });
      return {
        ...prev,
        [ex.workoutExerciseId]: {
          weight: value,
          reps: scaledReps != null ? String(scaledReps) : cur.reps,
        },
      };
    });
  }

  function parentSetForDrop(ex: ExerciseBlock, setNumber: number): SetRow | null {
    return (
      ex.sets.find((s) => s.setNumber === setNumber && s.segmentIndex === 1) ??
      ex.sets.find((s) => s.setNumber === setNumber) ??
      null
    );
  }

  function openDropComposer(ex: ExerciseBlock, setNumber?: number) {
    const targetSet = setNumber ?? ex.sets.reduce((m, s) => Math.max(m, s.setNumber), 0);
    const anchor = parentSetForDrop(ex, targetSet);
    if (!anchor) return;
    const lastEdit = setEdits[anchor.id];
    const anchorW = lastEdit ? parseOptionalNumber(lastEdit.weight) : anchor.weight;
    const anchorR = lastEdit ? parseOptionalNumber(lastEdit.reps) : anchor.reps;
    const dropW = defaultDropWeight(anchorW, ex.recentWeights);
    const dropR = scaleRepsForWeightChange({
      anchorWeight: anchorW,
      anchorReps: anchorR,
      nextWeight: dropW,
    });
    setDropTarget({ workoutExerciseId: ex.workoutExerciseId, setNumber: targetSet });
    setEditingDropId(null);
    setDropDraft({
      weight: dropW != null ? String(dropW) : "",
      reps: dropR != null ? String(dropR) : anchorR != null ? String(anchorR) : "",
    });
  }

  function bumpDropDraft(ex: ExerciseBlock, field: "weight" | "reps", value: string) {
    if (field === "reps") {
      setDropDraft((prev) => ({ ...prev, reps: value }));
      return;
    }
    const setNumber = dropTarget?.setNumber ?? ex.sets.reduce((m, s) => Math.max(m, s.setNumber), 0);
    const anchor = parentSetForDrop(ex, setNumber);
    const lastEdit = anchor ? setEdits[anchor.id] : undefined;
    const anchorW = lastEdit ? parseOptionalNumber(lastEdit.weight) : anchor?.weight ?? null;
    const anchorR = lastEdit ? parseOptionalNumber(lastEdit.reps) : anchor?.reps ?? null;
    const nextWeight = parseOptionalNumber(value);
    const scaled = scaleRepsForWeightChange({
      anchorWeight: anchorW,
      anchorReps: anchorR,
      nextWeight,
    });
    setDropDraft((prev) => ({
      weight: value,
      reps: scaled != null ? String(scaled) : prev.reps,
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
      setExercises((prev) => {
        let affectedId: string | null = null;
        const updated = prev.map((ex) => {
          if (!ex.sets.some((s) => s.id === setId)) return ex;
          affectedId = ex.workoutExerciseId;
          return {
            ...ex,
            sets: ex.sets.map((s) =>
              s.id !== setId ? s : { ...s, weight: data.weight, reps: data.reps },
            ),
          };
        });
        // Auto-reflect updated set into the next-set dynamic weight/rep suggestion
        if (affectedId) {
          const block = updated.find((e) => e.workoutExerciseId === affectedId);
          if (block) {
            const adapted = draftFromSuggestion(block, lighterDay, block.sets);
            setDrafts((d) => ({
              ...d,
              [affectedId!]: { weight: adapted.weight, reps: adapted.reps },
            }));
            setReasons((r) => ({ ...r, [affectedId!]: adapted.reason }));
          }
        }
        return updated;
      });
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

  function logSet(workoutExerciseId: string, opts?: { isDrop?: boolean; setNumber?: number }) {
    const isDrop = !!opts?.isDrop;
    const source = isDrop ? dropDraft : (drafts[workoutExerciseId] ?? { weight: "", reps: "" });
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/sets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workoutExerciseId,
          weight: source.weight === "" ? null : Number(source.weight),
          reps: source.reps === "" ? null : Number(source.reps),
          isDrop,
          setNumber: opts?.setNumber,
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
        segmentIndex: data.segmentIndex ?? 1,
        dropSegment: data.dropSegment ?? null,
        segmentKind: data.segmentKind ?? (isDrop ? "drop" : "main"),
        weight: data.weight,
        reps: data.reps,
        weightUnit: "lb",
        weightKind: "external",
      };

      setExercises((prev) => {
        const updated = prev.map((ex) => {
          if (ex.workoutExerciseId !== workoutExerciseId) return ex;
          const nextSets = [...ex.sets, newSet].sort(
            (a, b) => a.setNumber - b.setNumber || a.segmentIndex - b.segmentIndex,
          );
          return { ...ex, sets: nextSets };
        });
        if (!isDrop) {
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
        }
        return updated;
      });
      setSetEdits((prev) => ({
        ...prev,
        [newSet.id]: {
          weight: newSet.weight != null ? String(newSet.weight) : "",
          reps: newSet.reps != null ? String(newSet.reps) : "",
        },
      }));
      if (isDrop) setDropTarget(null);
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
      if (dropTarget?.workoutExerciseId === workoutExerciseId) setDropTarget(null);
      setSubstitutes(data.substitutes ?? []);
      setMovedNotice(null);
    });
  }

  function moveToNextDay(workoutExerciseId: string, exerciseName: string) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/exercises/${workoutExerciseId}/move-next`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        nextDate?: string;
        sessionPath?: string;
        alreadyOnNextDay?: boolean;
      };
      if (!res.ok || !data.nextDate || !data.sessionPath) {
        setError(data.error ?? "Couldn’t move that movement to the next day");
        return;
      }
      setExercises((prev) => prev.filter((ex) => ex.workoutExerciseId !== workoutExerciseId));
      setSkipTarget(null);
      setSubstitutes(null);
      if (dropTarget?.workoutExerciseId === workoutExerciseId) setDropTarget(null);
      setMovedNotice({ name: exerciseName, nextDate: data.nextDate, sessionPath: data.sessionPath });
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
      adoptExercise(blockFromAddResponse(data));
      setSubstitutes(null);
      setNextSuggestions((prev) =>
        prev ? prev.filter((s) => s.exerciseId !== exerciseId) : prev,
      );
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
      }
    } catch {
      setError("Couldn’t save exercise order");
    }
  }

  function moveExerciseStep(id: string, delta: -1 | 1) {
    if (!active || pending) return;
    const current = exercisesRef.current;
    const idx = current.findIndex((ex) => ex.workoutExerciseId === id);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= current.length) return;
    const reordered = [...current];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(nextIdx, 0, moved!);
    exercisesRef.current = reordered;
    setExercises(reordered);
    void persistOrder(reordered.map((ex) => ex.workoutExerciseId));
  }

  function updateDragPosition(clientY: number) {
    const activeDrag = draggingIdRef.current;
    if (!activeDrag) return;

    // Gentle edge auto-scroll when dragging near top/bottom of viewport
    if (clientY < 72) {
      window.scrollBy(0, -10);
    } else if (clientY > window.innerHeight - 72) {
      window.scrollBy(0, 10);
    }

    const current = exercisesRef.current;
    const fromIdx = current.findIndex((ex) => ex.workoutExerciseId === activeDrag);
    if (fromIdx < 0) return;

    const delta = clientY - dragOriginYRef.current;
    setDragOffsetY(delta);

    // Only check immediate neighbor in the direction of movement to avoid height-mismatch bounce
    const neighborIdx = delta < 0 ? fromIdx - 1 : delta > 0 ? fromIdx + 1 : -1;
    if (neighborIdx >= 0 && neighborIdx < current.length) {
      const neighborEl = sectionRefs.current.get(current[neighborIdx]!.workoutExerciseId);
      if (neighborEl) {
        const rect = neighborEl.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        const crossed =
          (neighborIdx < fromIdx && clientY < mid) ||
          (neighborIdx > fromIdx && clientY > mid);
        if (crossed) {
          const reordered = [...current];
          const [moved] = reordered.splice(fromIdx, 1);
          reordered.splice(neighborIdx, 0, moved!);
          exercisesRef.current = reordered;
          dragChangedRef.current = true;
          // Shift origin by the swapped slot height so the floating row stays glued under the finger
          const shift = neighborIdx < fromIdx ? -rect.height : rect.height;
          dragOriginYRef.current += shift;
          setDragOffsetY(clientY - dragOriginYRef.current);
          setExercises(reordered);
        }
      }
    }
  }

  function finishDrag() {
    dragCleanupRef.current?.();
    dragCleanupRef.current = null;
    if (!draggingIdRef.current) return;
    draggingIdRef.current = null;
    setDraggingId(null);
    setDragOffsetY(0);
    if (dragChangedRef.current) {
      dragChangedRef.current = false;
      void persistOrder(exercisesRef.current.map((ex) => ex.workoutExerciseId));
    }
  }

  function beginDrag(id: string, startY: number, mode: "touch" | "mouse") {
    if (!active || pending) return;
    dragCleanupRef.current?.();
    draggingIdRef.current = id;
    dragOriginYRef.current = startY;
    dragChangedRef.current = false;
    setDraggingId(id);
    setDragOffsetY(0);

    if (mode === "touch") {
      const onTouchMove = (ev: TouchEvent) => {
        if (ev.touches.length === 0) return;
        // Non-passive preventDefault stops iOS Safari from scrolling the page mid-drag
        ev.preventDefault();
        updateDragPosition(ev.touches[0]!.clientY);
      };
      const onTouchEnd = () => finishDrag();
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("touchend", onTouchEnd);
      window.addEventListener("touchcancel", onTouchEnd);
      dragCleanupRef.current = () => {
        window.removeEventListener("touchmove", onTouchMove);
        window.removeEventListener("touchend", onTouchEnd);
        window.removeEventListener("touchcancel", onTouchEnd);
      };
    } else {
      const onMouseMove = (ev: MouseEvent) => {
        ev.preventDefault();
        updateDragPosition(ev.clientY);
      };
      const onMouseUp = () => finishDrag();
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
      dragCleanupRef.current = () => {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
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
      setExercises((prev) => {
        const updated = prev.map((ex) => {
          if (ex.workoutExerciseId !== workoutExerciseId) return ex;
          const nextBlock: ExerciseBlock = {
            ...ex,
            variantId: data.variantId,
            variantName: data.variantName,
            suggestionLabel: data.suggestion?.label ?? ex.suggestionLabel,
            suggestionWeight:
              data.suggestion !== undefined ? data.suggestion.weight : ex.suggestionWeight,
            suggestionReps:
              data.suggestion !== undefined ? data.suggestion.reps : ex.suggestionReps,
            recentWeights: data.suggestion?.recentWeights ?? ex.recentWeights,
          };
          // Immediately reflect the new setup's cached weight/rep baseline
          const adapted = draftFromSuggestion(nextBlock, lighterDay, nextBlock.sets);
          setDrafts((d) => ({
            ...d,
            [workoutExerciseId]: { weight: adapted.weight, reps: adapted.reps },
          }));
          setReasons((r) => ({ ...r, [workoutExerciseId]: adapted.reason }));
          return nextBlock;
        });
        return updated;
      });
    });
  }

  function deleteSet(workoutExerciseId: string, target: SetRow) {
    if (saveTimers.current[target.id]) {
      clearTimeout(saveTimers.current[target.id]);
      delete saveTimers.current[target.id];
    }
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/sets/${target.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t remove set");
        return;
      }

      const isDrop = target.segmentIndex > 1;
      setExercises((prev) => {
        const updated = prev.map((ex) => {
          if (ex.workoutExerciseId !== workoutExerciseId) return ex;
          if (isDrop) {
            let dropIdx = 0;
            const remaining = ex.sets
              .filter((s) => s.id !== target.id)
              .map((s) => {
                if (s.setNumber !== target.setNumber || s.segmentIndex === 1) return s;
                dropIdx += 1;
                return {
                  ...s,
                  segmentIndex: dropIdx + 1,
                  dropSegment: s.segmentKind === "drop" ? dropIdx : s.dropSegment,
                };
              });
            return { ...ex, sets: remaining };
          }
          // Main set removed -> drop all segments with that setNumber and shift subsequent setNumbers down
          const remaining = ex.sets
            .filter((s) => s.setNumber !== target.setNumber)
            .map((s) =>
              s.setNumber > target.setNumber ? { ...s, setNumber: s.setNumber - 1 } : s,
            );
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
        const { [target.id]: _, ...rest } = prev;
        return rest;
      });
      setSetStatus((prev) => {
        const { [target.id]: _, ...rest } = prev;
        return rest;
      });
      if (editingDropId === target.id) setEditingDropId(null);
    });
  }

  function compactMovedSets(sets: SetRow[], dropId: string, targetSetNumber: number): SetRow[] {
    const drop = sets.find((s) => s.id === dropId);
    if (!drop) return sets;
    const without = sets.filter((s) => s.id !== dropId);
    const compactedSource = (() => {
      let dropIdx = 0;
      return without.map((s) => {
        if (s.setNumber !== drop.setNumber || s.segmentIndex === 1) return s;
        dropIdx += 1;
        return {
          ...s,
          segmentIndex: dropIdx + 1,
          dropSegment: s.segmentKind === "drop" ? dropIdx : s.dropSegment,
        };
      });
    })();
    const targetExtras = compactedSource.filter(
      (s) => s.setNumber === targetSetNumber && s.segmentIndex > 1,
    );
    const nextDropCount =
      targetExtras.filter((s) => s.segmentKind === "drop" || s.segmentIndex > 1).length + 1;
    const moved: SetRow = {
      ...drop,
      setNumber: targetSetNumber,
      segmentIndex: targetExtras.length + 2,
      dropSegment: drop.segmentKind === "drop" ? nextDropCount : drop.dropSegment,
    };
    return [...compactedSource, moved].sort(
      (a, b) => a.setNumber - b.setNumber || a.segmentIndex - b.segmentIndex,
    );
  }

  function moveDrop(workoutExerciseId: string, drop: SetRow, targetSetNumber: number) {
    if (drop.setNumber === targetSetNumber || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/sets/${drop.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetSetNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t move that drop");
        return;
      }
      setExercises((prev) =>
        prev.map((ex) =>
          ex.workoutExerciseId === workoutExerciseId
            ? { ...ex, sets: compactMovedSets(ex.sets, drop.id, targetSetNumber) }
            : ex,
        ),
      );
      setEditingDropId(null);
    });
  }

  function dropHostFromPoint(clientX: number, clientY: number): string | null {
    const el = document.elementFromPoint(clientX, clientY);
    const host = el?.closest("[data-drop-host]");
    return host?.getAttribute("data-drop-host") ?? null;
  }

  function finishDropDrag() {
    dropDragCleanupRef.current?.();
    dropDragCleanupRef.current = null;
    const dragging = draggingDropRef.current;
    const host = dropHoverHostRef.current;
    draggingDropRef.current = null;
    dropHoverHostRef.current = null;
    setDraggingDropId(null);
    setDropHoverHost(null);
    if (!dragging || !host) return;
    const [workoutExerciseId, setRaw] = host.split(":");
    const targetSetNumber = Number(setRaw);
    if (workoutExerciseId !== dragging.workoutExerciseId || !Number.isFinite(targetSetNumber)) return;
    const block = exercisesRef.current.find((ex) => ex.workoutExerciseId === workoutExerciseId);
    const drop = block?.sets.find((s) => s.id === dragging.id);
    if (!drop) return;
    moveDrop(workoutExerciseId, drop, targetSetNumber);
  }

  function beginDropDrag(
    drop: SetRow,
    workoutExerciseId: string,
    _start: { x: number; y: number },
    mode: "touch" | "mouse",
  ) {
    if (!active || pending) return;
    void _start;
    dropDragCleanupRef.current?.();
    draggingDropRef.current = {
      id: drop.id,
      workoutExerciseId,
      fromSetNumber: drop.setNumber,
    };
    dropHoverHostRef.current = `${workoutExerciseId}:${drop.setNumber}`;
    setDraggingDropId(drop.id);
    setDropHoverHost(`${workoutExerciseId}:${drop.setNumber}`);
    setEditingDropId(null);
    setDropTarget(null);

    const updateHover = (x: number, y: number) => {
      if (y < 72) window.scrollBy(0, -10);
      else if (y > window.innerHeight - 72) window.scrollBy(0, 10);
      const host = dropHostFromPoint(x, y);
      dropHoverHostRef.current = host;
      setDropHoverHost(host);
    };

    if (mode === "touch") {
      const onTouchMove = (ev: TouchEvent) => {
        if (ev.touches.length === 0) return;
        ev.preventDefault();
        updateHover(ev.touches[0]!.clientX, ev.touches[0]!.clientY);
      };
      const onTouchEnd = () => finishDropDrag();
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("touchend", onTouchEnd);
      window.addEventListener("touchcancel", onTouchEnd);
      dropDragCleanupRef.current = () => {
        window.removeEventListener("touchmove", onTouchMove);
        window.removeEventListener("touchend", onTouchEnd);
        window.removeEventListener("touchcancel", onTouchEnd);
      };
    } else {
      const onMouseMove = (ev: MouseEvent) => updateHover(ev.clientX, ev.clientY);
      const onMouseUp = () => finishDropDrag();
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
      dropDragCleanupRef.current = () => {
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
      };
    }
  }

  function complete() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as { error?: string; editing?: boolean };
      if (!res.ok) {
        setError(data.error ?? "Failed to publish");
        return;
      }
      router.push(data.editing ? "/session" : `/session/${workoutId}/feedback`);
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
      if (data.restored && data.historyPath) {
        router.push(data.historyPath);
      } else {
        router.push("/session");
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--ink-muted)]">{hint}</p>
        <div className="flex items-center gap-2">
          {active && exercises.length > 1 ? (
            <button
              type="button"
              onClick={() => setReorderMode((on) => !on)}
              className={`inline-flex h-9 items-center rounded-lg px-3 text-sm font-medium transition ${
                reorderMode
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              {reorderMode ? "Done" : "Reorder"}
            </button>
          ) : null}
          {!reorderMode ? (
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
          ) : null}
        </div>
      </div>

      {reorderMode ? (
        <ul className="space-y-2">
          {exercises.map((ex, idx) => {
            const isDragging = draggingId === ex.workoutExerciseId;
            return (
              <li
                key={ex.workoutExerciseId}
                ref={(el) => {
                  if (el) sectionRefs.current.set(ex.workoutExerciseId, el);
                  else sectionRefs.current.delete(ex.workoutExerciseId);
                }}
                style={
                  isDragging
                    ? { transform: `translate3d(0, ${dragOffsetY}px, 0)` }
                    : undefined
                }
                className={`relative flex items-center gap-2.5 rounded-[var(--radius)] border px-2.5 py-2.5 select-none ${
                  isDragging
                    ? "z-20 border-[var(--accent)] bg-[var(--bg-elevated)] shadow-lg ring-1 ring-[var(--accent)]"
                    : "border-[var(--line)] bg-[var(--bg-elevated)]"
                }`}
              >
                <button
                  type="button"
                  aria-label={`Drag ${ex.exerciseName}`}
                  onTouchStart={(e) => {
                    if (e.touches[0]) beginDrag(ex.workoutExerciseId, e.touches[0].clientY, "touch");
                  }}
                  onMouseDown={(e) => {
                    if (e.button === 0) beginDrag(ex.workoutExerciseId, e.clientY, "mouse");
                  }}
                  className="flex h-11 w-10 shrink-0 touch-none select-none cursor-grab items-center justify-center rounded-lg bg-[var(--control)] text-lg leading-none text-[var(--ink-muted)] active:cursor-grabbing active:text-[var(--accent)]"
                >
                  ⋮⋮
                </button>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-[family-name:var(--font-sora)] text-sm font-semibold text-[var(--ink)]">
                    {ex.exerciseName}
                  </p>
                  {ex.variantName ? (
                    <p className="break-words text-xs text-[var(--ink-muted)]">{ex.variantName}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0 || pending}
                    aria-label={`Move ${ex.exerciseName} up`}
                    onClick={() => moveExerciseStep(ex.workoutExerciseId, -1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] text-sm text-[var(--ink)] disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={idx === exercises.length - 1 || pending}
                    aria-label={`Move ${ex.exerciseName} down`}
                    onClick={() => moveExerciseStep(ex.workoutExerciseId, 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] text-sm text-[var(--ink)] disabled:opacity-30"
                  >
                    ↓
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : exercises.map((ex) => {
        const draft = drafts[ex.workoutExerciseId] ?? { weight: "", reps: "" };
        const reason = reasons[ex.workoutExerciseId] ?? ex.suggestionLabel;
        const isSkipping = skipTarget === ex.workoutExerciseId;
        const isAddingDrop = dropTarget?.workoutExerciseId === ex.workoutExerciseId;
        const dropParentSetNumber =
          dropTarget?.workoutExerciseId === ex.workoutExerciseId
            ? dropTarget.setNumber
            : ex.sets.reduce((m, s) => Math.max(m, s.setNumber), 0);
        const weightUnit = ex.sets[0] ? unitSuffix(ex.sets[0].weightUnit) : undefined;
        const isDragging = draggingId === ex.workoutExerciseId;

        // Live total + adjusted reps calculation across all logged sets & drop segments
        const liveSets = ex.sets.map((s) => {
          const edit = setEdits[s.id];
          return {
            weight: edit ? parseOptionalNumber(edit.weight) : s.weight,
            reps: edit ? parseOptionalNumber(edit.reps) : s.reps,
            isDrop: s.segmentKind === "drop" || s.segmentIndex > 1,
          };
        });
        const repSummary = computeWeightedReps(liveSets, ex.suggestionWeight);

        // Dynamic weight step increment based on current active load & movement history
        const draftWeightNum = parseOptionalNumber(draft.weight);
        const lastLoggedWeight = liveSets[liveSets.length - 1]?.weight ?? null;
        const activeLoad = draftWeightNum ?? lastLoggedWeight ?? ex.suggestionWeight;
        const dynamicStep = weightStepFor(activeLoad, ex.recentWeights);
        const dropStep = weightStepFor(
          parseOptionalNumber(dropDraft.weight) ?? lastLoggedWeight ?? ex.suggestionWeight,
          ex.recentWeights,
        );

        return (
          <section
            key={ex.workoutExerciseId}
            ref={(el) => {
              if (el) sectionRefs.current.set(ex.workoutExerciseId, el);
              else sectionRefs.current.delete(ex.workoutExerciseId);
            }}
            style={
              isDragging
                ? { transform: `translate3d(0, ${dragOffsetY}px, 0)` }
                : undefined
            }
            className={`relative space-y-2.5 border-t border-[var(--line)] pt-4 ${
              isDragging
                ? "z-20 rounded-[var(--radius)] bg-[var(--bg-elevated)] px-2 pb-3 shadow-lg ring-1 ring-[var(--accent)]"
                : ""
            }`}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                {active && exercises.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Drag to reorder ${ex.exerciseName}`}
                    onTouchStart={(e) => {
                      if (e.touches[0]) beginDrag(ex.workoutExerciseId, e.touches[0].clientY, "touch");
                    }}
                    onMouseDown={(e) => {
                      if (e.button === 0) beginDrag(ex.workoutExerciseId, e.clientY, "mouse");
                    }}
                    className="flex h-10 w-9 shrink-0 touch-none select-none cursor-grab items-center justify-center rounded-lg text-base leading-none text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink)] active:cursor-grabbing active:text-[var(--accent)]"
                  >
                    ⋮⋮
                  </button>
                ) : null}
                <h2 className="min-w-0 flex-1 break-words font-[family-name:var(--font-sora)] text-base font-semibold text-[var(--ink)] sm:text-lg">
                  {ex.exerciseName}
                </h2>
              </div>
              {active ? (
                <div className="flex items-center gap-2 sm:contents">
                  <SetupPicker
                    aria-label={`${ex.exerciseName} setup`}
                    className="min-w-0 flex-1 sm:w-52 sm:flex-none"
                    exerciseId={ex.exerciseId}
                    variants={ex.variants}
                    value={ex.variantId ?? ""}
                    currentVariantId={ex.variantId}
                    disabled={pending}
                    onChange={(variantId) => changeVariant(ex.workoutExerciseId, variantId)}
                    onVariantCreated={(variant) => {
                      setExercises((prev) =>
                        prev.map((row) =>
                          row.exerciseId === ex.exerciseId && !row.variants.some((item) => item.id === variant.id)
                            ? { ...row, variants: [...row.variants, { id: variant.id, name: variant.name }] }
                            : row,
                        ),
                      );
                    }}
                  />
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setSkipTarget(ex.workoutExerciseId);
                      setSkipReason(SKIP_REASONS[0].id);
                      setSubstitutes(null);
                    }}
                    className="h-9 shrink-0 px-2 text-sm text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-60"
                  >
                    Remove
                  </button>
                </div>
              ) : ex.variantName ? (
                <span className="text-sm text-[var(--ink-muted)] sm:shrink-0">{ex.variantName}</span>
              ) : null}
            </div>

            {!isSkipping && ex.sets.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-medium text-[var(--accent)]">
                  {repSummary.rawTotal} total reps
                </span>
                {repSummary.weightedTotal !== repSummary.rawTotal ? (
                  <span className="text-[var(--ink-muted)]">
                    {repSummary.weightedTotal} adjusted reps
                  </span>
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
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => confirmSkip(ex.workoutExerciseId)}
                    className="btn-primary !min-h-0 !px-3 !py-2 text-sm disabled:opacity-60"
                  >
                    Remove
                  </button>
                  {canMoveToNextDay && ex.sets.length === 0 ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => moveToNextDay(ex.workoutExerciseId, ex.exerciseName)}
                      className="btn-secondary !min-h-0 !px-3 !py-2 text-sm disabled:opacity-60"
                    >
                      Move to next day
                    </button>
                  ) : null}
                  <button type="button" onClick={() => setSkipTarget(null)} className="btn-secondary !min-h-0 !px-3 !py-2 text-sm">
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {!isSkipping && ex.sets.length > 0 ? (
              <div className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)]">
                <div className="grid grid-cols-[1.75rem_1fr_auto_1fr_2.25rem] items-center gap-1 border-b border-[var(--line)] px-2 py-1.5 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)] sm:grid-cols-[2.25rem_1fr_auto_1fr_2.5rem] sm:px-3">
                  <span>#</span>
                  <span>Weight</span>
                  <span className="text-center">×</span>
                  <span>Reps</span>
                  <span className="sr-only">Actions</span>
                </div>
                <ul>
                  {groupExerciseSets(ex.sets).map((group) => {
                    const s = group.main;
                    const edit = setEdits[s.id] ?? {
                      weight: s.weight != null ? String(s.weight) : "",
                      reps: s.reps != null ? String(s.reps) : "",
                    };
                    const rowWeightNum = parseOptionalNumber(edit.weight) ?? s.weight;
                    const rowStep = weightStepFor(rowWeightNum ?? activeLoad, ex.recentWeights);
                    const st = setStatus[s.id];
                    const detail = repSummary.perSet[group.mainIndex];
                    const composingHere =
                      isAddingDrop && dropParentSetNumber === s.setNumber;

                    const dropHost = `${ex.workoutExerciseId}:${s.setNumber}`;
                    const dropHovering = dropHoverHost === dropHost && draggingDropId != null;

                    return (
                      <li
                        key={s.id}
                        data-drop-host={dropHost}
                        className={`border-t border-[var(--line)] first:border-t-0 ${
                          dropHovering ? "bg-[var(--accent-soft)]/25" : ""
                        }`}
                      >
                        {!active ? (
                          <div className="grid grid-cols-[1.75rem_1fr] gap-2 px-2 py-2 text-sm tabular-nums text-[var(--ink)] sm:px-3">
                            <span className="text-[var(--ink-muted)]">{s.setNumber}</span>
                            <span>
                              {s.weight != null
                                ? `${s.weight}${unitSuffix(s.weightUnit) ?? ""}`
                                : "BW"}{" "}
                              × {s.reps ?? "—"}
                              {group.drops.length > 0 ? (
                                <span className="text-[var(--ink-muted)]">
                                  {" "}
                                  {group.drops
                                    .map(({ row }) =>
                                      `drop ${
                                        row.weight != null
                                          ? `${row.weight}${unitSuffix(row.weightUnit) ?? ""}`
                                          : "BW"
                                      } × ${row.reps ?? "—"}`,
                                    )
                                    .join(" · ")}
                                </span>
                              ) : null}
                            </span>
                          </div>
                        ) : (
                          <div className="grid grid-cols-[1.75rem_1fr_auto_1fr_2.25rem] items-center gap-1 px-2 py-1.5 sm:grid-cols-[2.25rem_1fr_auto_1fr_2.5rem] sm:px-3">
                            <div className="flex flex-col leading-tight">
                              <span className="text-sm tabular-nums text-[var(--ink-muted)]">
                                {s.setNumber}
                              </span>
                              {detail && detail.scale !== 1 ? (
                                <span className="text-[9px] tabular-nums text-[var(--ink-muted)]">
                                  {detail.scale}×
                                </span>
                              ) : null}
                            </div>
                            <InlineStepper
                              label={`Set ${s.setNumber} weight`}
                              value={edit.weight}
                              onChange={(v) => bumpSetEdit(s.id, "weight", v)}
                              step={rowStep}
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
                                  onClick={() => deleteSet(ex.workoutExerciseId, s)}
                                  className="flex h-8 w-8 items-center justify-center rounded-lg text-sm text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-50"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {active && group.drops.length > 0 ? (
                          <div className="space-y-1 px-2 pb-1.5 sm:px-3">
                            {group.drops.map(({ row }) => {
                              const dropEdit = setEdits[row.id] ?? {
                                weight: row.weight != null ? String(row.weight) : "",
                                reps: row.reps != null ? String(row.reps) : "",
                              };
                              const dropWeightNum = parseOptionalNumber(dropEdit.weight) ?? row.weight;
                              const dropRowStep = weightStepFor(dropWeightNum ?? activeLoad, ex.recentWeights);
                              const dropSt = setStatus[row.id];
                              const editingThisDrop = editingDropId === row.id;
                              const dropLabel = `${
                                dropEdit.weight.trim() === ""
                                  ? "BW"
                                  : `${dropEdit.weight}${unitSuffix(row.weightUnit) ?? ""}`
                              } × ${dropEdit.reps.trim() === "" ? "—" : dropEdit.reps}`;
                              const mainSetNumbers = groupExerciseSets(ex.sets).map((g) => g.main.setNumber);
                              const setIdx = mainSetNumbers.indexOf(row.setNumber);

                              return (
                                <div
                                  key={row.id}
                                  className={`flex flex-wrap items-center gap-1 rounded-md py-0.5 ${
                                    draggingDropId === row.id ? "opacity-60" : ""
                                  }`}
                                >
                                  <button
                                    type="button"
                                    aria-label={`Drag drop on set ${row.setNumber}`}
                                    onTouchStart={(e) => {
                                      if (e.touches[0]) {
                                        beginDropDrag(
                                          row,
                                          ex.workoutExerciseId,
                                          { x: e.touches[0].clientX, y: e.touches[0].clientY },
                                          "touch",
                                        );
                                      }
                                    }}
                                    onMouseDown={(e) => {
                                      if (e.button === 0) {
                                        beginDropDrag(
                                          row,
                                          ex.workoutExerciseId,
                                          { x: e.clientX, y: e.clientY },
                                          "mouse",
                                        );
                                      }
                                    }}
                                    className="flex h-7 w-6 shrink-0 touch-none select-none cursor-grab items-center justify-center rounded-md text-xs text-[var(--ink-muted)] active:cursor-grabbing active:text-[var(--accent)]"
                                  >
                                    ⋮⋮
                                  </button>
                                  <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--accent)]">
                                    drop
                                  </span>
                                  {editingThisDrop ? (
                                    <>
                                      <InlineStepper
                                        label={`Set ${row.setNumber} drop weight`}
                                        value={dropEdit.weight}
                                        onChange={(v) => bumpSetEdit(row.id, "weight", v)}
                                        step={dropRowStep}
                                        min={0}
                                        emptyAs={0}
                                        wide
                                        compact
                                        unit={weightUnit}
                                      />
                                      <span className="text-xs text-[var(--ink-muted)]">×</span>
                                      <InlineStepper
                                        label={`Set ${row.setNumber} drop reps`}
                                        value={dropEdit.reps}
                                        onChange={(v) => bumpSetEdit(row.id, "reps", v)}
                                        step={1}
                                        min={0}
                                        emptyAs={0}
                                        compact
                                      />
                                      <button
                                        type="button"
                                        disabled={pending}
                                        aria-label={`Done editing drop on set ${row.setNumber}`}
                                        onClick={() => setEditingDropId(null)}
                                        className="flex h-7 w-7 items-center justify-center rounded-md text-sm font-medium text-[var(--accent)] disabled:opacity-50"
                                      >
                                        ✓
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={pending}
                                      aria-label={`Edit drop on set ${row.setNumber}: ${dropLabel}`}
                                      onClick={() => {
                                        setDropTarget(null);
                                        setEditingDropId(row.id);
                                      }}
                                      className="rounded-md px-1 py-0.5 text-xs tabular-nums text-[var(--ink)] hover:bg-[var(--accent-soft)]/40 hover:text-[var(--accent)] disabled:opacity-50"
                                    >
                                      {dropLabel}
                                    </button>
                                  )}
                                  <div className="ml-auto flex items-center">
                                    <button
                                      type="button"
                                      disabled={pending || setIdx <= 0}
                                      aria-label={`Move drop on set ${row.setNumber} to previous set`}
                                      onClick={() =>
                                        moveDrop(ex.workoutExerciseId, row, mainSetNumbers[setIdx - 1]!)
                                      }
                                      className="flex h-7 w-7 items-center justify-center rounded-md text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-30"
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      disabled={pending || setIdx < 0 || setIdx >= mainSetNumbers.length - 1}
                                      aria-label={`Move drop on set ${row.setNumber} to next set`}
                                      onClick={() =>
                                        moveDrop(ex.workoutExerciseId, row, mainSetNumbers[setIdx + 1]!)
                                      }
                                      className="flex h-7 w-7 items-center justify-center rounded-md text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-30"
                                    >
                                      ↓
                                    </button>
                                    {dropSt ? (
                                      <span
                                        className={`w-6 text-center text-[10px] ${
                                          dropSt === "saving"
                                            ? "text-[var(--ink-muted)]"
                                            : dropSt === "saved"
                                              ? "text-[var(--accent)]"
                                              : "text-[var(--danger)]"
                                        }`}
                                        aria-live="polite"
                                      >
                                        {dropSt === "saving" ? "…" : dropSt === "saved" ? "✓" : "!"}
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={pending}
                                        aria-label={`Remove drop on set ${row.setNumber}`}
                                        onClick={() => deleteSet(ex.workoutExerciseId, row)}
                                        className="flex h-7 w-7 items-center justify-center rounded-md text-sm text-[var(--ink-muted)] hover:text-[var(--danger)] disabled:opacity-50"
                                      >
                                        ×
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}

                        {active && composingHere ? (
                          <div className="space-y-1.5 px-2 pb-2 sm:px-3">
                            <div className="flex flex-wrap items-center gap-1">
                              <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--accent)]">
                                drop on set
                              </span>
                              {groupExerciseSets(ex.sets).map((g) => (
                                <button
                                  key={g.main.id}
                                  type="button"
                                  disabled={pending}
                                  aria-label={`Attach drop to set ${g.main.setNumber}`}
                                  onClick={() => openDropComposer(ex, g.main.setNumber)}
                                  className={`flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-xs tabular-nums ${
                                    dropParentSetNumber === g.main.setNumber
                                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                      : "border border-[var(--line)] text-[var(--ink-muted)]"
                                  }`}
                                >
                                  {g.main.setNumber}
                                </button>
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              <InlineStepper
                                label="Drop set weight"
                                value={dropDraft.weight}
                                onChange={(v) => bumpDropDraft(ex, "weight", v)}
                                step={dropStep}
                                min={0}
                                emptyAs={0}
                                wide
                                compact
                                unit={weightUnit}
                              />
                              <span className="text-xs text-[var(--ink-muted)]">×</span>
                              <InlineStepper
                                label="Drop set reps"
                                value={dropDraft.reps}
                                onChange={(v) => bumpDropDraft(ex, "reps", v)}
                                step={1}
                                min={0}
                                emptyAs={defaultReps(ex)}
                                compact
                              />
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() =>
                                  logSet(ex.workoutExerciseId, {
                                    isDrop: true,
                                    setNumber: dropParentSetNumber,
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
                                aria-label="Save drop"
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                disabled={pending}
                                onClick={() => setDropTarget(null)}
                                className="flex h-7 w-7 items-center justify-center rounded-md text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
                                aria-label="Cancel drop"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        ) : null}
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
                  onChange={(v) => bumpDraft(ex, "weight", v)}
                  step={dynamicStep}
                  min={0}
                  emptyAs={0}
                  wide
                  unit={weightUnit}
                />
                <span className="text-sm text-[var(--ink-muted)]">×</span>
                <InlineStepper
                  label="New set reps"
                  value={draft.reps}
                  onChange={(v) => bumpDraft(ex, "reps", v)}
                  step={1}
                  min={0}
                  emptyAs={defaultReps(ex)}
                />
                <div className="ml-auto flex items-center gap-1.5">
                  {ex.sets.length > 0 ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (isAddingDrop) setDropTarget(null);
                        else openDropComposer(ex);
                      }}
                      className="h-9 rounded-lg border border-[var(--line)] px-2.5 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)] disabled:opacity-60"
                    >
                      + Drop
                    </button>
                  ) : null}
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
          </section>
        );
      })}

      {movedNotice ? (
        <div className="surface space-y-2 p-3">
          <p className="text-sm text-[var(--ink)]">
            {movedNotice.name} is on the {formatDay(movedNotice.nextDate)} draft.
          </p>
          <a href={movedNotice.sessionPath} className="text-sm text-[var(--accent)] hover:underline">
            Open next day draft
          </a>
        </div>
      ) : null}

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
          <MovementPicker
            aria-label="Add movement"
            className="flex-1"
            exercises={catalog}
            value={addExerciseId}
            onChange={setAddExerciseId}
            onExerciseCreated={(exercise) => {
              setCatalog((prev) =>
                prev.some((item) => item.id === exercise.id)
                  ? prev
                  : [...prev, { id: exercise.id, name: exercise.name, uses: exercise.uses ?? 0, searchText: exercise.searchText }],
              );
              setAddExerciseId(exercise.id);
            }}
          />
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
            {editingPublished ? "Cancel edit" : "Discard draft"}
          </button>
          <DeleteWorkoutButton workoutId={workoutId} afterHref="/session" />
        </div>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">This workout is published.</p>
      )}
    </div>
  );
}

function isDropSegment(s: SetRow): boolean {
  return s.segmentKind === "drop" || s.segmentIndex > 1;
}

function groupExerciseSets(sets: SetRow[]) {
  const groups: { main: SetRow; mainIndex: number; drops: { row: SetRow; index: number }[] }[] = [];
  sets.forEach((row, index) => {
    if (!isDropSegment(row) || groups.length === 0) {
      groups.push({ main: row, mainIndex: index, drops: [] });
      return;
    }
    groups[groups.length - 1]!.drops.push({ row, index });
  });
  return groups;
}

function defaultReps(ex: ExerciseBlock): number {
  if (ex.suggestionReps != null) return Math.max(0, ex.suggestionReps);
  if (ex.targetRepsMin != null && ex.targetRepsMax != null) {
    return Math.max(0, Math.round((ex.targetRepsMin + ex.targetRepsMax) / 2));
  }
  return 8;
}
