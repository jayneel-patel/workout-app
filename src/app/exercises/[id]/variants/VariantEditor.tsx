"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type VariantRow = {
  id: string;
  name: string;
  implement: string | null;
  angle: string | null;
  attachment: string | null;
  stance: string | null;
  grip: string | null;
};

const IMPLEMENTS = ["", "barbell", "dumbbell", "smith", "cable", "machine", "plate_loaded", "ez_bar", "bodyweight", "unknown"];
const ANGLES = ["", "flat", "incline", "decline"];

export function VariantEditor({
  exerciseId,
  exerciseSlug,
  variants: initial,
}: {
  exerciseId: string;
  exerciseSlug: string;
  variants: VariantRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<VariantRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  function startEdit(v: VariantRow) {
    setEditing(v.id);
    setDraft({ ...v });
    setError(null);
    setSaved(null);
  }

  function cancel() {
    setEditing(null);
    setDraft(null);
    setError(null);
  }

  function save() {
    if (!draft || !editing) return;
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/exercises/${exerciseId}/variants/${editing}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          implement: draft.implement || null,
          angle: draft.angle || null,
          attachment: draft.attachment || null,
          stance: draft.stance || null,
          grip: draft.grip || null,
        }),
      });
      const data = (await res.json()) as { name?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Save failed");
        return;
      }
      setRows((prev) => prev.map((r) => (r.id === editing ? { ...draft, name: data.name ?? draft.name } : r)));
      setSaved(editing);
      setEditing(null);
      setDraft(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-[var(--line)]/70">
        {rows.map((v) => {
          const isEdit = editing === v.id && draft;
          return (
            <li key={v.id} className="space-y-3 py-4">
              {!isEdit ? (
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div>
                    <p className="text-[var(--ink)]">{v.name}</p>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {[v.implement, v.angle, v.attachment, v.stance, v.grip].filter(Boolean).join(" · ") || "—"}
                      {saved === v.id ? " · saved" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startEdit(v)}
                    className="text-xs text-[var(--accent)] hover:underline"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <label className="block space-y-1 text-sm">
                    <span className="text-[var(--ink-muted)]">Display name</span>
                    <input
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="block w-full max-w-md rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                    />
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <label className="space-y-1 text-sm">
                      <span className="text-[var(--ink-muted)]">Implement</span>
                      <select
                        value={draft.implement ?? ""}
                        onChange={(e) => setDraft({ ...draft, implement: e.target.value || null })}
                        className="block rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                      >
                        {IMPLEMENTS.map((x) => (
                          <option key={x || "empty"} value={x}>
                            {x || "—"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-[var(--ink-muted)]">Angle</span>
                      <select
                        value={draft.angle ?? ""}
                        onChange={(e) => setDraft({ ...draft, angle: e.target.value || null })}
                        className="block rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                      >
                        {ANGLES.map((x) => (
                          <option key={x || "empty"} value={x}>
                            {x || "—"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="min-w-[10rem] flex-1 space-y-1 text-sm">
                      <span className="text-[var(--ink-muted)]">Attachment</span>
                      <input
                        value={draft.attachment ?? ""}
                        onChange={(e) => setDraft({ ...draft, attachment: e.target.value || null })}
                        placeholder="MAG Short, Preacher, Upright…"
                        className="block w-full rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                      />
                    </label>
                    <label className="space-y-1 text-sm">
                      <span className="text-[var(--ink-muted)]">Grip</span>
                      <input
                        value={draft.grip ?? ""}
                        onChange={(e) => setDraft({ ...draft, grip: e.target.value || null })}
                        placeholder="hammer, close…"
                        className="block rounded-md border border-[var(--line)] bg-transparent px-3 py-2 text-[var(--ink)]"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={save}
                      className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                    >
                      {pending ? "Saving…" : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={cancel}
                      className="rounded-md border border-[var(--line)] px-3 py-1.5 text-sm text-[var(--ink-muted)]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <p className="text-xs text-[var(--ink-muted)]">
        Exercise slug: <span className="font-mono">{exerciseSlug}</span>
      </p>
    </div>
  );
}
