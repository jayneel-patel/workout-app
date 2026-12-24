"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function DeleteWorkoutButton({
  workoutId,
  label = "Delete workout",
  afterHref,
}: {
  workoutId: string;
  label?: string;
  afterHref?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (!window.confirm("Delete this workout and its sets? This cannot be undone.")) return;
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/workouts/${workoutId}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; historyPath?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t delete that workout");
        return;
      }
      router.push(afterHref ?? data.historyPath ?? "/workouts");
      router.refresh();
    });
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={pending}
        onClick={remove}
        className="inline-flex min-h-[44px] items-center text-sm text-[var(--danger)] hover:underline disabled:opacity-60"
      >
        {pending ? "Deleting…" : label}
      </button>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
