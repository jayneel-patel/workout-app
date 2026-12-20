"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Open a history/import workout in the editable Train runner. */
export function OpenInTrainButton({ workoutId }: { workoutId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function open() {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/sessions/${workoutId}/promote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "in_progress" }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; sessionPath?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t open for editing");
        return;
      }
      router.push(data.sessionPath ?? `/session/${workoutId}`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-1">
      <button type="button" disabled={pending} onClick={open} className="btn-secondary disabled:opacity-60">
        {pending ? "Opening…" : "Edit in Train"}
      </button>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
