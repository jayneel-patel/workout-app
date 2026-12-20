"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { newClientId } from "@/lib/id";
import { todayIso } from "@/lib/workouts/paths";

type VariantOpt = { id: string; name: string };
type CatalogExercise = { id: string; name: string; uses: number };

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
}: {
  templateId: string;
  defaultDate?: string;
  defaultStatus?: "in_progress" | "planned";
  returnPath?: string | null;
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
                  <select
                    value={ex.variantId}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r.key === ex.key ? { ...r, variantId: e.target.value } : r)),
                      )
                    }
                    className="h-9 max-w-[11rem] rounded-lg border border-[var(--line)] bg-[var(--control)] px-2 text-sm text-[var(--ink)]"
                  >
                    <option value="">Any setup</option>
                    {variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeRow(ex.key)}
                    className="h-9 px-2 text-sm text-[var(--ink-muted)] hover:text-[var(--danger)]"
                  >
                    Remove
                  </button>
                </li>
              );
            })
          )}
        </ul>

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
          <button type="button" onClick={addRow} className="btn-secondary !min-h-0">
            Add to plan
          </button>
        </div>
      </div>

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
