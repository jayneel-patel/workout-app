"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function SkipSessionButton({ workoutId }: { workoutId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function skip() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/skip`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed");
        return;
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
        className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-60"
      >
        {pending ? "Skipping…" : "Skip"}
      </button>
      {error ? <p className="text-[11px] text-red-600">{error}</p> : null}
    </div>
  );
}
