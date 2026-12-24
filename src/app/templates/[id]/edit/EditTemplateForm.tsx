"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { MovementPicker } from "@/components/MovementPicker";
import { SetupPicker } from "@/components/SetupPicker";
import { newClientId } from "@/lib/id";

type CatalogExercise = { id: string; name: string; uses: number; searchText?: string };
type VariantRow = { id: string; name: string };
type DraftRow = {
  key: string;
  exerciseId: string;
  variantId: string;
  defaultSets: string;
  targetRepsMin: string;
  targetRepsMax: string;
};

export function EditTemplateForm({
  templateId,
  initial,
  catalog: catalogProp,
}: {
  templateId: string;
  initial: {
    name: string;
    notes: string;
    exercises: Omit<DraftRow, "key">[];
  };
  catalog: CatalogExercise[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [catalog, setCatalog] = useState(catalogProp);
  const [name, setName] = useState(initial.name);
  const [notes, setNotes] = useState(initial.notes);
  const [rows, setRows] = useState<DraftRow[]>(() =>
    initial.exercises.map((e) => ({ ...e, key: newClientId() })),
  );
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

  function moveRow(index: number, delta: -1 | 1) {
    setRows((prev) => {
      const nextIndex = index + delta;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item!);
      return copy;
    });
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
      const res = await fetch(`/api/templates/${templateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save");
        return;
      }
      router.push(`/templates/${templateId}`);
      router.refresh();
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
          className="block w-full max-w-md rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-[var(--ink-muted)]">Notes</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="block w-full max-w-xl rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
        />
      </label>

      <div className="space-y-4">
        {rows.map((row, idx) => {
          const variants = variantsByExercise[row.exerciseId] ?? [];
          return (
            <div key={row.key} className="flex flex-wrap items-end gap-3 border-t border-[var(--line)]/60 pt-4">
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">#{idx + 1}</span>
                <MovementPicker
                  aria-label={`Movement ${idx + 1}`}
                  className="min-w-[12rem]"
                  exercises={catalog}
                  value={row.exerciseId}
                  onChange={(exerciseId) => updateRow(row.key, { exerciseId })}
                  onExerciseCreated={(exercise) => {
                    setCatalog((prev) =>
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
                  emptyLabel="Any"
                  onChange={(variantId) => updateRow(row.key, { variantId })}
                  onVariantCreated={(variant) => {
                    setVariantsByExercise((prev) => {
                      const current = prev[row.exerciseId] ?? [];
                      if (current.some((item) => item.id === variant.id)) return prev;
                      return { ...prev, [row.exerciseId]: [...current, { id: variant.id, name: variant.name }] };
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
                  value={row.targetRepsMin}
                  onChange={(e) => updateRow(row.key, { targetRepsMin: e.target.value })}
                  className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-[var(--ink-muted)]">Reps max</span>
                <input
                  type="number"
                  value={row.targetRepsMax}
                  onChange={(e) => updateRow(row.key, { targetRepsMax: e.target.value })}
                  className="block w-20 rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
                />
              </label>
              <div className="flex items-center gap-1.5">
                {rows.length > 1 ? (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveRow(idx, -1)}
                      aria-label={`Move exercise ${idx + 1} up`}
                      className="h-9 rounded-md border border-[var(--line)] px-2 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === rows.length - 1}
                      onClick={() => moveRow(idx, 1)}
                      aria-label={`Move exercise ${idx + 1} down`}
                      className="h-9 rounded-md border border-[var(--line)] px-2 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                      className="h-9 px-2 text-xs text-[var(--ink-muted)] hover:text-[var(--danger)]"
                    >
                      Remove
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() =>
            setRows((prev) => [
              ...prev,
              {
                key: newClientId(),
                exerciseId: catalog[0]?.id ?? "",
                variantId: "",
                defaultSets: "3",
                targetRepsMin: "8",
                targetRepsMax: "12",
              },
            ])
          }
          className="text-sm text-[var(--accent)] hover:underline"
        >
          + Add exercise
        </button>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--on-accent)] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save changes"}
      </button>
    </form>
  );
}
