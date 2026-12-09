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
        setMessage(data.error ?? "Seed failed");
        return;
      }
      const n = data.created?.length ?? 0;
      const skipped = data.skippedExisting?.length ?? 0;
      setMessage(
        n
          ? `Created ${n} template${n === 1 ? "" : "s"} (${data.style})${skipped ? ` · skipped ${skipped} existing` : ""}`
          : skipped
            ? `Nothing new — ${skipped} already exist`
            : "No templates could be inferred yet",
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={seed}
        className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)] disabled:opacity-60"
      >
        {pending ? "Seeding…" : "Seed from history"}
      </button>
      {message ? <p className="text-[11px] text-[var(--ink-muted)]">{message}</p> : null}
    </div>
  );
}
