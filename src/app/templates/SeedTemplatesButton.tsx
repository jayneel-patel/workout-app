"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function SeedTemplatesButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function seed() {
    setMessage(null);
    startTransition(async () => {
      const res = await fetch("/api/templates/seed", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Couldn’t build plans from history");
        return;
      }
      const n = data.created?.length ?? 0;
      const skipped = data.skippedExisting?.length ?? 0;
      setMessage(
        n
          ? `Added ${n} plan${n === 1 ? "" : "s"} from your recent workouts${skipped ? ` · ${skipped} already existed` : ""}`
          : skipped
            ? `Nothing new — you already have ${skipped}`
            : "Need a bit more history before plans can be inferred",
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <button type="button" disabled={pending} onClick={seed} className="btn-secondary disabled:opacity-60">
        {pending ? "Building…" : "Build from history"}
      </button>
      {message ? <p className="text-xs text-[var(--ink-muted)]">{message}</p> : null}
    </div>
  );
}
