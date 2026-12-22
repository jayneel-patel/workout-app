"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { SearchSelect } from "@/components/SearchSelect";
import { formatDay } from "@/lib/format/date";
import { newClientId } from "@/lib/id";
import { todayIso } from "@/lib/workouts/paths";

type VariantOpt = { id: string; name: string };
type CatalogExercise = { id: string; name: string; uses: number; searchText?: string };

type Row = {
  key: string;
  exerciseId: string;
  exerciseName: string;
  variantId: string;
  variants: VariantOpt[];
  defaultSets: number | null;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
};

function toRow(ex: {
  templateExerciseId?: string;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variants: VariantOpt[];
  defaultSets?: number | null;
  targetRepsMin?: number | null;
  targetRepsMax?: number | null;
}): Row {
  return {
    key: ex.templateExerciseId ?? newClientId(),
    exerciseId: ex.exerciseId,
    exerciseName: ex.exerciseName,
    variantId: ex.variantId ?? "",
    variants: ex.variants,
    defaultSets: ex.defaultSets ?? null,
    targetRepsMin: ex.targetRepsMin ?? null,
    targetRepsMax: ex.targetRepsMax ?? null,
  };
}

export function SessionSetupForm({
  templateId,
  exercises: initial,
  catalog: catalogProp = [],
  defaultDate,
  defaultStatus = "in_progress",
  returnPath = null,
  setupNote = null,
}: {
  templateId: string;
  defaultDate?: string;
  defaultStatus?: "in_progress" | "planned";
  returnPath?: string | null;
  setupNote?: string | null;
  exercises: {
    templateExerciseId: string;
    position: number;
    exerciseId: string;
    exerciseName: string;
    variantId: string | null;
    variantName: string | null;
    variants: VariantOpt[];
    defaultSets?: number | null;
    targetRepsMin?: number | null;
    targetRepsMax?: number | null;
  }[];
  catalog?: CatalogExercise[];
}) {
  const catalog = catalogProp ?? [];
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(defaultDate ?? todayIso());
  const [status, setStatus] = useState<"in_progress" | "planned">(defaultStatus);
  const [rows, setRows] = useState<Row[]>(() => initial.map(toRow));
  const [addExerciseId, setAddExerciseId] = useState(catalog[0]?.id ?? "");
  const [movedNotice, setMovedNotice] = useState<string | null>(null);
  const [variantsByExercise, setVariantsByExercise] = useState<Record<string, VariantOpt[]>>(() => {
    const init: Record<string, VariantOpt[]> = {};
    for (const ex of initial) init[ex.exerciseId] = ex.variants;
    return init;
  });

  useEffect(() => {
    const ids = [...new Set(rows.map((r) => r.exerciseId).filter(Boolean))];
    for (const id of ids) {
      if (variantsByExercise[id]) continue;
      void fetch(`/api/exercises/${id}/variants`)
        .then((r) => r.json())
        .then((data: { variants?: VariantOpt[] }) => {
          setVariantsByExercise((prev) => (prev[id] ? prev : { ...prev, [id]: data.variants ?? [] }));
        })
        .catch(() => {
          setVariantsByExercise((prev) => (prev[id] ? prev : { ...prev, [id]: [] }));
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.map((r) => r.exerciseId).join(",")]);

  function removeRow(key: string) {
    setRows((prev) => prev.filter((r) => r.key !== key));
    setMovedNotice(null);
  }

  function moveRowToNextDay(row: Row) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/sessions/move-exercise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          performedOn: date,
          exerciseId: row.exerciseId,
          variantId: row.variantId || null,
        }),
      });
      const data = (await res.json()) as { error?: string; nextDate?: string };
      if (!res.ok || !data.nextDate) {
        setError(data.error ?? "Couldn’t move that move to the next day");
        return;
      }
      setRows((prev) => prev.filter((r) => r.key !== row.key));
      setMovedNotice(`${row.exerciseName} is on the ${formatDay(data.nextDate)} draft.`);
    });
  }

  function addRow() {
    if (!addExerciseId) return;
    const cat = catalog.find((c) => c.id === addExerciseId);
    if (!cat) return;
    if (rows.some((r) => r.exerciseId === addExerciseId)) {
      setError("That move is already in today’s plan");
      return;
    }
    setError(null);
    setRows((prev) => [
      ...prev,
      {
        key: newClientId(),
        exerciseId: cat.id,
        exerciseName: cat.name,
        variantId: "",
        variants: variantsByExercise[cat.id] ?? [],
        defaultSets: null,
        targetRepsMin: null,
        targetRepsMax: null,
      },
    ]);
  }

  function start() {
    setError(null);
    if (!rows.length) {
      setError("Add at least one exercise before starting");
      return;
    }
    startTransition(async () => {
      const exercisePlan = rows.map((r) => ({
        exerciseId: r.exerciseId,
        variantId: r.variantId || null,
        defaultSets: r.defaultSets,
        targetRepsMin: r.targetRepsMin,
        targetRepsMax: r.targetRepsMax,
      }));

      const res = await fetch("/api/sessions/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId,
          performedOn: date,
          status,
          exercisePlan,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        sessionPath?: string;
        workoutId?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t start — try again");
        return;
      }
      if (status === "planned") {
        router.push(returnPath ?? "/session");
        router.refresh();
        return;
      }
      router.push(data.sessionPath ?? `/session/${data.workoutId}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {setupNote ? (
        <p className="rounded-[var(--radius)] bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent-deep)]">
          {setupNote}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="block min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
          />
        </label>
        <div className="flex gap-2 pb-0.5">
          <button
            type="button"
            onClick={() => setStatus("in_progress")}
            className={`min-h-[48px] rounded-[var(--radius)] px-4 text-sm font-medium ${
              status === "in_progress"
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "border border-[var(--line)] text-[var(--ink-muted)]"
            }`}
          >
            Train now
          </button>
          <button
            type="button"
            onClick={() => setStatus("planned")}
            className={`min-h-[48px] rounded-[var(--radius)] px-4 text-sm font-medium ${
              status === "planned"
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "border border-[var(--line)] text-[var(--ink-muted)]"
            }`}
          >
            Schedule
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
            This day’s plan
          </h2>
          <p className="text-xs text-[var(--ink-muted)]">Add or remove before you start</p>
        </div>

        <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
          {rows.length === 0 ? (
            <li className="px-3 py-3 text-sm text-[var(--ink-muted)]">No exercises yet — add one below.</li>
          ) : (
            rows.map((ex, idx) => {
              const variants = variantsByExercise[ex.exerciseId] ?? ex.variants;
              return (
                <li key={ex.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
                  <span className="w-5 text-xs tabular-nums text-[var(--ink-muted)]">{idx + 1}</span>
                  <p className="min-w-0 flex-1 text-sm font-medium text-[var(--ink)]">{ex.exerciseName}</p>
                  <SearchSelect
                    aria-label={`${ex.exerciseName} setup`}
                    className="w-full max-w-[14rem] sm:w-52"
                    value={ex.variantId}
                    placeholder="Search setup"
                    options={[
                      { value: "", label: "Any setup" },
                      ...variants.map((v) => ({ value: v.id, label: v.name })),
                    ]}
                    onChange={(variantId) =>
                      setRows((prev) =>
                        prev.map((r) => (r.key === ex.key ? { ...r, variantId } : r)),
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(ex.key)}
                    className="h-9 px-2 text-sm text-[var(--ink-muted)] hover:text-[var(--danger)]"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => moveRowToNextDay(ex)}
                    className="h-9 px-2 text-sm text-[var(--accent)] hover:underline disabled:opacity-60"
                  >
                    Move to next day
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchSelect
            aria-label="Add movement"
            className="flex-1"
            value={addExerciseId}
            placeholder="Search movements"
            options={catalog.map((c) => ({ value: c.id, label: c.name, searchText: c.searchText }))}
            onChange={setAddExerciseId}
          />
          <button type="button" onClick={addRow} className="btn-secondary !min-h-0">
            Add to plan
          </button>
        </div>
      </div>

      {movedNotice ? <p className="text-sm text-[var(--ink)]">{movedNotice}</p> : null}
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <button
        type="button"
        disabled={pending || rows.length === 0}
        onClick={start}
        className="btn-primary w-full disabled:opacity-60 sm:w-auto"
      >
        {pending ? "Starting…" : status === "planned" ? "Save for later" : "Start workout"}
      </button>
    </div>
  );
}
