"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function ArchiveButton({ templateId }: { templateId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function archive() {
    if (!confirm("Archive this template? You can still keep past sessions.")) return;
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/templates/${templateId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Archive failed");
        return;
      }
      router.push("/templates");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={archive}
        className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-60"
      >
        {pending ? "Archiving…" : "Archive"}
      </button>
      {error ? <p className="text-[11px] text-red-600">{error}</p> : null}
    </div>
  );
}
