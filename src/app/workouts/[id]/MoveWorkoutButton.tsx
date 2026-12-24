"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function MoveWorkoutButton({ workoutId }: { workoutId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function move() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/workouts/${workoutId}/move-next`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string; path?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t move that workout");
        return;
      }
      router.push(data.path ?? "/workouts");
      router.refresh();
    });
  }

  return (
    <div className="space-y-1">
      <button type="button" disabled={pending} onClick={move} className="btn-secondary disabled:opacity-60">
        {pending ? "Moving…" : "Move to next day"}
      </button>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
