"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { todayIso, workoutPath } from "@/lib/workouts/paths";

export function DateJump({ defaultDate }: { defaultDate?: string }) {
  const router = useRouter();
  const [date, setDate] = useState(defaultDate ?? todayIso());

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
        router.push(workoutPath(date));
      }}
    >
      <label className="space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Jump to date</span>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="block rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)] outline-none focus:border-[var(--accent)]"
        />
      </label>
      <button
        type="submit"
        className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white"
      >
        Open
      </button>
      <p className="w-full text-xs text-[var(--ink-muted)]">
        Or type the URL directly: <span className="font-mono">/workouts/YYYY-MM-DD</span>
      </p>
    </form>
  );
}
