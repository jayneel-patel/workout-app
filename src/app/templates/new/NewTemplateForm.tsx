"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { MovementPicker } from "@/components/MovementPicker";
import { SetupPicker } from "@/components/SetupPicker";
import { newClientId } from "@/lib/id";

type CatalogExercise = { id: string; name: string; uses: number; searchText?: string };
type VariantRow = { id: string; name: string; implement: string | null; angle: string | null };

type DraftRow = {
  key: string;
  exerciseId: string;
  variantId: string;
  defaultSets: string;
  targetRepsMin: string;
  targetRepsMax: string;
};

function emptyRow(exercises: CatalogExercise[]): DraftRow {
  return {
    key: newClientId(),
    exerciseId: exercises[0]?.id ?? "",
    variantId: "",
    defaultSets: "3",
    targetRepsMin: "8",
    targetRepsMax: "12",
  };
}

export function NewTemplateForm({ exercises: initialExercises }: { exercises: CatalogExercise[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [exercises, setExercises] = useState(initialExercises);
  const [rows, setRows] = useState<DraftRow[]>(() => [emptyRow(initialExercises)]);
  const [variantsByExercise, setVariantsByExercise] = useState<Record<string, VariantRow[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ids = [...new Set(rows.map((r) => r.exerciseId).filter(Boolean))];
    for (const id of ids) {
      if (variantsByExercise[id]) continue;
      void fetch(`/api/exercises/${id}/variants`)
        .then((r) => r.json())
        .then((data: { variants?: VariantRow[] }) => {
          setVariantsByExercise((prev) => (prev[id] ? prev : { ...prev, [id]: data.variants ?? [] }));
        })
        .catch(() => {
          setVariantsByExercise((prev) => (prev[id] ? prev : { ...prev, [id]: [] }));
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.map((r) => r.exerciseId).join(",")]);

  function updateRow(key: string, patch: Partial<DraftRow>) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        if (patch.exerciseId && patch.exerciseId !== r.exerciseId) next.variantId = "";
        return next;
      }),
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const payload = {
        name,
        notes: notes || null,
        exercises: rows
          .filter((r) => r.exerciseId)
          .map((r) => ({
            exerciseId: r.exerciseId,
            variantId: r.variantId || null,
            defaultSets: r.defaultSets ? Number(r.defaultSets) : null,
            targetRepsMin: r.targetRepsMin ? Number(r.targetRepsMin) : null,
            targetRepsMax: r.targetRepsMax ? Number(r.targetRepsMax) : null,
          })),
      };
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save");
        return;
      }
      router.push(`/templates/${data.id}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <label className="block space-y-1 text-sm">
        <span className="text-[var(--ink-muted)]">Name</span>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="block w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          placeholder="Push A"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-[var(--ink-muted)]">Notes</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="block w-full max-w-xl rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)] outline-none focus:border-[var(--accent)]"
        />
      </label>

      <div className="space-y-4">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
          Exercises
        </h2>
        {rows.map((row, idx) => {
          const variants = variantsByExercise[row.exerciseId] ?? [];
          return (
            <div key={row.key} className="flex flex-wrap items-end gap-3 border-t border-[var(--line)]/60 pt-4">
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">#{idx + 1}</span>
                <MovementPicker
                  aria-label={`Movement ${idx + 1}`}
                  className="min-w-[12rem]"
                  exercises={exercises}
                  value={row.exerciseId}
                  onChange={(exerciseId) => updateRow(row.key, { exerciseId })}
                  onExerciseCreated={(exercise) => {
                    setExercises((prev) =>
                      prev.some((item) => item.id === exercise.id)
                        ? prev
                        : [...prev, { id: exercise.id, name: exercise.name, uses: exercise.uses ?? 0, searchText: exercise.searchText }],
                    );
                    updateRow(row.key, { exerciseId: exercise.id });
                  }}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">Setup</span>
                <SetupPicker
                  aria-label={`Setup ${idx + 1}`}
                  className="min-w-[10rem]"
                  exerciseId={row.exerciseId}
                  variants={variants}
                  value={row.variantId}
                  currentVariantId={row.variantId}
                  emptyLabel="Any / decide later"
                  onChange={(variantId) => updateRow(row.key, { variantId })}
                  onVariantCreated={(variant) => {
                    setVariantsByExercise((prev) => {
                      const current = prev[row.exerciseId] ?? [];
                      if (current.some((item) => item.id === variant.id)) return prev;
                      return { ...prev, [row.exerciseId]: [...current, { id: variant.id, name: variant.name, implement: variant.implement ?? null, angle: variant.angle ?? null }] };
                    });
                  }}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">Sets</span>
                <input
                  type="number"
                  min={1}
                  value={row.defaultSets}
                  onChange={(e) => updateRow(row.key, { defaultSets: e.target.value })}
                  className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">Reps min</span>
                <input
                  type="number"
                  min={0}
                  value={row.targetRepsMin}
                  onChange={(e) => updateRow(row.key, { targetRepsMin: e.target.value })}
                  className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">Reps max</span>
                <input
                  type="number"
                  min={0}
                  value={row.targetRepsMax}
                  onChange={(e) => updateRow(row.key, { targetRepsMax: e.target.value })}
                  className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                />
              </label>
              {rows.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                  className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
                >
                  Remove
                </button>
              ) : null}
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => setRows((prev) => [...prev, emptyRow(exercises)])}
          className="text-sm text-[var(--accent)] hover:underline"
        >
          + Add exercise
        </button>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={pending || !exercises.length}
        className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save template"}
      </button>
    </form>
  );
}
