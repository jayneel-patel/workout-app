"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatDay } from "@/lib/format/date";

type Preview = {
  performedOn: string;
  title: string | null;
  weekday: string | null;
  location: string | null;
  exercises: { name: string; lines: string[] }[];
  existing: { id: string; title: string | null; status: string }[];
  alreadySaved: boolean;
  savedOn: string | null;
};

export function NotesImportPanel({
  date,
  onDateChange,
}: {
  date: string;
  onDateChange: (next: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function runPreview() {
    setError(null);
    setPreview(null);
    startTransition(async () => {
      const res = await fetch("/api/workouts/import-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, date }),
      });
      const data = (await res.json()) as { preview?: Preview; error?: string };
      if (!res.ok || !data.preview) {
        setError(data.error ?? "Could not read those notes");
        return;
      }
      setPreview(data.preview);
      setReplaceExisting(data.preview.existing.length > 0);
      if (data.preview.performedOn !== date) onDateChange(data.preview.performedOn);
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/workouts/import-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          date: preview?.performedOn ?? date,
          confirm: true,
          replaceExisting,
        }),
      });
      const data = (await res.json()) as { path?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not save that workout");
        return;
      }
      router.push(data.path ?? "/workouts");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <label className="block space-y-1 text-sm">
        <span className="text-[var(--ink-muted)]">Notes for this workout</span>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPreview(null);
          }}
          rows={12}
          placeholder={"December 18 2026\nThursday\nChest, Triceps\nBench Press\n135 x 8"}
          className="block w-full rounded-md border border-[var(--line)] bg-transparent px-3 py-2 font-mono text-sm text-[var(--ink)]"
        />
      </label>
      <p className="text-sm text-[var(--ink-muted)]">
        Paste one day from your notes. If the year is missing, the date above is used.
      </p>
      <button
        type="button"
        disabled={pending || !text.trim()}
        onClick={runPreview}
        className="btn-secondary disabled:opacity-50"
      >
        {pending && !preview ? "Reading…" : "Preview notes"}
      </button>

      {preview ? (
        <div className="surface space-y-4 p-4">
          <div>
            <p className="font-medium text-[var(--ink)]">{preview.title ?? "Untitled workout"}</p>
            <p className="text-sm text-[var(--ink-muted)]">
              {formatDay(preview.performedOn)}
              {preview.location ? ` · ${preview.location}` : ""}
            </p>
          </div>
          <ul className="space-y-3 text-sm">
            {preview.exercises.map((ex) => (
              <li key={ex.name}>
                <p className="font-medium text-[var(--ink)]">{ex.name}</p>
                {ex.lines.length > 0 ? (
                  <p className="mt-1 whitespace-pre-wrap text-[var(--ink-muted)]">{ex.lines.join("\n")}</p>
                ) : (
                  <p className="mt-1 text-[var(--ink-muted)]">No sets read</p>
                )}
              </li>
            ))}
          </ul>

          {preview.alreadySaved ? (
            <p className="text-sm text-[var(--ink-muted)]">
              This notes workout is already saved
              {preview.savedOn ? ` on ${formatDay(preview.savedOn)}` : ""}.
            </p>
          ) : null}

          {preview.existing.length > 0 && !preview.alreadySaved ? (
            <div className="space-y-2 text-sm">
              <p className="text-[var(--ink)]">
                {formatDay(preview.performedOn)} already has{" "}
                {preview.existing.map((w) => w.title ?? "a workout").join(", ")}.
              </p>
              <label className="flex items-center gap-2 text-[var(--ink)]">
                <input
                  type="radio"
                  name="existing-day"
                  checked={replaceExisting}
                  onChange={() => setReplaceExisting(true)}
                />
                Replace that day’s workout with these notes
              </label>
              <label className="flex items-center gap-2 text-[var(--ink)]">
                <input
                  type="radio"
                  name="existing-day"
                  checked={!replaceExisting}
                  onChange={() => setReplaceExisting(false)}
                />
                Keep both workouts on this day
              </label>
            </div>
          ) : null}

          <button
            type="button"
            disabled={pending || preview.alreadySaved}
            onClick={save}
            className="btn-primary disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save workout"}
          </button>
        </div>
      ) : null}

      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
