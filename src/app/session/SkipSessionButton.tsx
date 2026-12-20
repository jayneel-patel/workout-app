"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function SkipSessionButton({
  workoutId,
  editingPublished = false,
}: {
  workoutId: string;
  editingPublished?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function skip() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/skip`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        restored?: boolean;
        historyPath?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t skip");
        return;
      }
      if (data.restored && data.historyPath) {
        router.push(data.historyPath);
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={skip}
        className="inline-flex min-h-[44px] items-center px-2 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-60"
      >
        {pending ? (editingPublished ? "Restoring…" : "Skipping…") : editingPublished ? "Cancel edit" : "Skip"}
      </button>
      {error ? <p className="text-[11px] text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
