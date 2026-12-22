"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function IncrementForm({ exerciseId, initial }: { exerciseId: string; initial: number | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(initial != null ? String(initial) : "");
  const [message, setMessage] = useState<string | null>(null);

  function save() {
    setMessage(null);
    startTransition(async () => {
      const res = await fetch(`/api/exercises/${exerciseId}/increment`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultIncrement: value.trim() ? Number(value) : null }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setMessage(res.ok ? "Saved" : (data.error ?? "Couldn’t save"));
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="surface space-y-2 p-4">
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Weight step after a solid session</span>
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="lb"
          className="block min-h-[48px] w-full max-w-[10rem] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      <p className="text-xs text-[var(--ink-muted)]">
        Leave blank to keep suggesting the last weight. A step is used only after every working set hit the last reps.
      </p>
      <button type="button" disabled={pending} onClick={save} className="btn-secondary disabled:opacity-60">
        {pending ? "Saving…" : "Save step"}
      </button>
      {message ? <p className="text-xs text-[var(--ink-muted)]">{message}</p> : null}
    </div>
  );
}
