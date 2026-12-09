"use client";

import { useRouter } from "next/navigation";

export function StartSessionButton({ templateId }: { templateId: string }) {
  const router = useRouter();

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => router.push(`/session/setup?templateId=${templateId}`)}
        className="rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
      >
        Start / plan
      </button>
    </div>
  );
}
