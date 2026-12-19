"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

export function EditableWorkoutTitle({
  workoutId,
  initialTitle,
  className = "page-title text-3xl lg:text-4xl",
}: {
  workoutId: string;
  initialTitle: string;
  className?: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [draft, setDraft] = useState(initialTitle);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitle(initialTitle);
    setDraft(initialTitle);
  }, [initialTitle]);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  function save() {
    const next = draft.trim();
    if (!next) {
      setError("Title can’t be empty.");
      return;
    }
    if (next === title) {
      setEditing(false);
      setError(null);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Couldn’t update title");
        return;
      }
      setTitle(data.title ?? next);
      setDraft(data.title ?? next);
      setEditing(false);
      router.refresh();
    });
  }

  if (editing) {
    return (
      <div className="space-y-1.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            maxLength={120}
            aria-label="Workout title"
            disabled={pending}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDraft(title);
                setError(null);
                setEditing(false);
              }
            }}
            className="h-11 min-w-[12rem] flex-1 rounded-lg border border-[var(--accent)] bg-[var(--control)] px-3 font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)] outline-none sm:text-2xl"
          />
          <button
            type="submit"
            disabled={pending}
            className="btn-primary !min-h-0 h-11 px-4 text-sm disabled:opacity-60"
          >
            Save
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setDraft(title);
              setError(null);
              setEditing(false);
            }}
            className="btn-secondary !min-h-0 h-11 px-3 text-sm disabled:opacity-60"
          >
            Cancel
          </button>
        </form>
        {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <h1 className={className}>{title}</h1>
      <button
        type="button"
        onClick={() => {
          setDraft(title);
          setError(null);
          setEditing(true);
        }}
        className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs font-medium text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
      >
        Rename
      </button>
    </div>
  );
}
