"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { MovementPicker } from "@/components/MovementPicker";
import { SearchSelect } from "@/components/SearchSelect";
import { SetupPicker } from "@/components/SetupPicker";
import { newClientId } from "@/lib/id";
import { NotesImportPanel } from "./NotesImportPanel";

type CatalogExercise = { id: string; name: string; uses: number; searchText?: string };
type VariantRow = {
  id: string;
  name: string;
  implement: string | null;
  angle: string | null;
  attachment: string | null;
};

type DraftBlock = {
  key: string;
  exerciseId: string;
  variantId: string;
  /** When set, creates/matches a new setup instead of picking an existing id */
  customSetup: boolean;
  implement: string;
  angle: string;
  attachment: string;
  label: string;
  weight: string;
  reps: string;
};

const IMPLEMENTS = ["", "barbell", "dumbbell", "smith", "cable", "machine", "plate_loaded", "ez_bar", "bodyweight"];
const ANGLES = ["", "flat", "incline", "decline"];

function emptyBlock(exercises: CatalogExercise[]): DraftBlock {
  const first = exercises[0];
  return {
    key: newClientId(),
    exerciseId: first?.id ?? "",
    variantId: "",
    customSetup: false,
    implement: "",
    angle: "",
    attachment: "",
    label: first?.name ?? "",
    weight: "",
    reps: "",
  };
}

export function CreateWorkoutForm({
  exercises: initialExercises,
  attachments = [],
  defaultDate,
}: {
  exercises: CatalogExercise[];
  attachments?: string[];
  defaultDate: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exercises, setExercises] = useState(initialExercises);
  const [date, setDate] = useState(defaultDate);
  const [mode, setMode] = useState<"manual" | "notes">("manual");
  const [title, setTitle] = useState("");
  const [blocks, setBlocks] = useState<DraftBlock[]>(() => [emptyBlock(initialExercises)]);
  const [variantsByExercise, setVariantsByExercise] = useState<Record<string, VariantRow[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ids = [...new Set(blocks.map((b) => b.exerciseId).filter(Boolean))];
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
    // Only react to exercise ids on blocks; cache prevents repeat fetches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks.map((b) => b.exerciseId).join(",")]);

  function updateBlock(key: string, patch: Partial<DraftBlock>) {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.key !== key) return b;
        const next = { ...b, ...patch };
        if (patch.exerciseId && patch.exerciseId !== b.exerciseId) {
          const ex = exercises.find((e) => e.id === patch.exerciseId);
          next.label = ex?.name ?? next.label;
          next.variantId = "";
          next.customSetup = false;
        }
        return next;
      }),
    );
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const payload = {
        performedOn: date,
        title: title || undefined,
        exercises: blocks.map((b) => {
          const ex = exercises.find((e) => e.id === b.exerciseId);
          const base: {
            label: string;
            exerciseId: string;
            variantId?: string;
            setup?: {
              implement?: string;
              angle?: string | null;
              attachment?: string | null;
            };
            sets?: { weight: number | null; reps: number | null }[];
          } = {
            label: b.label || ex?.name || "Exercise",
            exerciseId: b.exerciseId,
          };
          if (b.customSetup) {
            base.setup = {
              implement: b.implement || undefined,
              angle: (b.angle || null) as string | null,
              attachment: b.attachment.trim() || null,
            };
          } else if (b.variantId) {
            base.variantId = b.variantId;
          } else {
            base.setup = {};
          }
          const weight = b.weight.trim() ? Number(b.weight) : null;
          const reps = b.reps.trim() ? Number(b.reps) : null;
          if (weight != null || reps != null) {
            base.sets = [{ weight, reps }];
          }
          return base;
        }),
      };

      const res = await fetch("/api/workouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { path?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not create workout");
        return;
      }
      router.push(data.path ?? "/workouts");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("manual")}
          className={`rounded-md px-3 py-2 text-sm font-medium ${
            mode === "manual"
              ? "bg-[var(--accent)] text-[var(--on-accent)]"
              : "border border-[var(--line)] text-[var(--ink-muted)]"
          }`}
        >
          Enter manually
        </button>
        <button
          type="button"
          onClick={() => setMode("notes")}
          className={`rounded-md px-3 py-2 text-sm font-medium ${
            mode === "notes"
              ? "bg-[var(--accent)] text-[var(--on-accent)]"
              : "border border-[var(--line)] text-[var(--ink-muted)]"
          }`}
        >
          Paste from notes
        </button>
      </div>

      <div className="flex flex-wrap gap-4">
        <label className="space-y-1 text-sm">
          <span className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="block rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
          />
        </label>
        {mode === "manual" ? (
        <label className="min-w-[12rem] flex-1 space-y-1 text-sm">
          <span className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Optional"
            className="block w-full rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
          />
        </label>
        ) : null}
      </div>

      {mode === "notes" ? (
        <NotesImportPanel date={date} onDateChange={setDate} />
      ) : (
      <>
      <ul className="space-y-6">
        {blocks.map((b, idx) => {
          const variants = variantsByExercise[b.exerciseId] ?? [];
          return (
            <li key={b.key} className="space-y-3 border-t border-[var(--line)] pt-4">
              <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Exercise {idx + 1}</p>
              <div className="flex flex-wrap gap-3">
                <label className="min-w-[14rem] flex-1 space-y-1 text-sm">
                  <span className="text-[var(--ink-muted)]">Movement</span>
                  <MovementPicker
                    aria-label={`Movement ${idx + 1}`}
                    exercises={exercises}
                    value={b.exerciseId}
                    onChange={(exerciseId) => updateBlock(b.key, { exerciseId })}
                    onExerciseCreated={(exercise) => {
                      setExercises((prev) =>
                        prev.some((item) => item.id === exercise.id)
                          ? prev
                          : [...prev, { id: exercise.id, name: exercise.name, uses: exercise.uses ?? 0, searchText: exercise.searchText }],
                      );
                      updateBlock(b.key, { exerciseId: exercise.id });
                    }}
                  />
                </label>
                <label className="min-w-[10rem] space-y-1 text-sm">
                  <span className="text-[var(--ink-muted)]">Weight</span>
                  <input
                    value={b.weight}
                    onChange={(e) => updateBlock(b.key, { weight: e.target.value })}
                    inputMode="decimal"
                    className="block w-full rounded-md border border-[var(--line)] bg-transparent px-3 py-2 tabular-nums text-[var(--ink)]"
                  />
                </label>
                <label className="min-w-[6rem] space-y-1 text-sm">
                  <span className="text-[var(--ink-muted)]">Reps</span>
                  <input
                    value={b.reps}
                    onChange={(e) => updateBlock(b.key, { reps: e.target.value })}
                    inputMode="numeric"
                    className="block w-full rounded-md border border-[var(--line)] bg-transparent px-3 py-2 tabular-nums text-[var(--ink)]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-sm">
                <button
                  type="button"
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    !b.customSetup
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "border border-[var(--line)] text-[var(--ink-muted)]"
                  }`}
                  onClick={() => updateBlock(b.key, { customSetup: false })}
                >
                  Existing setup
                </button>
                <button
                  type="button"
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    b.customSetup
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "border border-[var(--line)] text-[var(--ink-muted)]"
                  }`}
                  onClick={() => updateBlock(b.key, { customSetup: true, variantId: "" })}
                >
                  New setup
                </button>
              </div>

              {!b.customSetup ? (
                <label className="block max-w-md space-y-1 text-sm">
                  <span className="text-[var(--ink-muted)]">Variant</span>
                  <SetupPicker
                    aria-label={`Variant ${idx + 1}`}
                    exerciseId={b.exerciseId}
                    variants={variants}
                    value={b.variantId}
                    currentVariantId={b.variantId}
                    emptyLabel="Default / infer from movement"
                    onChange={(variantId) => updateBlock(b.key, { variantId })}
                    onVariantCreated={(variant) => {
                      setVariantsByExercise((prev) => {
                        const current = prev[b.exerciseId] ?? [];
                        if (current.some((item) => item.id === variant.id)) return prev;
                        return {
                          ...prev,
                          [b.exerciseId]: [
                            ...current,
                            {
                              id: variant.id,
                              name: variant.name,
                              implement: variant.implement ?? null,
                              angle: variant.angle ?? null,
                              attachment: variant.attachment ?? null,
                            },
                          ],
                        };
                      });
                    }}
                  />
                </label>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <label className="space-y-1 text-sm">
                    <span className="text-[var(--ink-muted)]">Implement</span>
                    <select
                      value={b.implement}
                      onChange={(e) => updateBlock(b.key, { implement: e.target.value })}
                      className="block rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                    >
                      {IMPLEMENTS.map((v) => (
                        <option key={v || "any"} value={v}>
                          {v || "—"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-sm">
                    <span className="text-[var(--ink-muted)]">Angle</span>
                    <select
                      value={b.angle}
                      onChange={(e) => updateBlock(b.key, { angle: e.target.value })}
                      className="block rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                    >
                      {ANGLES.map((v) => (
                        <option key={v || "any"} value={v}>
                          {v || "—"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="min-w-[10rem] flex-1 space-y-1 text-sm">
                    <span className="text-[var(--ink-muted)]">Attachment</span>
                    <SearchSelect
                      aria-label={`Attachment ${idx + 1}`}
                      value={b.attachment}
                      allowCustom
                      placeholder="Search or type an attachment"
                      options={attachments.map((attachment) => ({
                        value: attachment,
                        label: attachment,
                      }))}
                      onChange={(attachment) => updateBlock(b.key, { attachment })}
                    />
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => setBlocks((prev) => [...prev, emptyBlock(exercises)])}
          className="rounded-md border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink-muted)] hover:border-[var(--accent)]"
        >
          Add exercise
        </button>
        {blocks.length > 1 ? (
          <button
            type="button"
            onClick={() => setBlocks((prev) => prev.slice(0, -1))}
            className="rounded-md border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink-muted)] hover:border-[var(--accent)]"
          >
            Remove last
          </button>
        ) : null}
        <button
          type="button"
          disabled={pending || !blocks.length}
          onClick={submit}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--on-accent)] disabled:opacity-50"
        >
          {pending ? "Saving…" : "Create workout"}
        </button>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </>
      )}
    </div>
  );
}
