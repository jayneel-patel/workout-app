"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ANALYTICS_FLOOR_DATE } from "@/lib/analytics/floor";
import { todayIso } from "@/lib/workouts/paths";

export function RangeFilter({
  from,
  to,
  preset,
  basePath = "/analytics",
  muscle,
  usesFloor = true,
}: {
  from: string;
  to: string;
  preset: string;
  basePath?: string;
  muscle?: string;
  usesFloor?: boolean;
}) {
  const router = useRouter();
  const [customFrom, setCustomFrom] = useState(from);
  const [customTo, setCustomTo] = useState(to);

  function go(next: { range?: string; from?: string; to?: string; muscle?: string }) {
    const qs = new URLSearchParams();
    if (next.range) qs.set("range", next.range);
    if (next.from) qs.set("from", next.from);
    if (next.to && next.to !== todayIso()) qs.set("to", next.to);
    const muscleVal = next.muscle ?? muscle;
    if (muscleVal && muscleVal !== "all") qs.set("muscle", muscleVal);

    const existing = basePath.includes("?") ? basePath.split("?")[1] : "";
    if (existing) {
      for (const [k, v] of new URLSearchParams(existing)) {
        if (k === "range" || k === "from" || k === "to" || k === "muscle") continue;
        qs.set(k, v);
      }
    }
    const path = basePath.split("?")[0]!;
    const q = qs.toString();
    router.push(q ? `${path}?${q}` : path);
  }

  const pills: { id: string; label: string }[] = [
    ...(usesFloor ? [{ id: "since_2025", label: "Since 2025" }] : []),
    { id: "all", label: "All history" },
    { id: "90d", label: "90 days" },
    { id: "180d", label: "6 months" },
    { id: "365d", label: "1 year" },
  ];

  const muscles = [
    "all",
    "chest",
    "lats",
    "upper_back",
    "front_delts",
    "side_delts",
    "rear_delts",
    "biceps",
    "triceps",
    "abs",
    "traps",
    "lower_back",
    "forearms",
    "quads",
    "hamstrings",
    "glutes",
    "calves",
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {pills.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() =>
              go({
                range: p.id === "since_2025" ? undefined : p.id,
                to,
              })
            }
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
              preset === p.id
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "border border-[var(--line)] bg-[var(--bg-elevated)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {muscles.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() =>
              go({
                range: preset === "since_2025" ? undefined : preset,
                to,
                muscle: m,
              })
            }
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              (muscle ?? "all") === m
                ? "bg-[var(--accent-deep)] text-[var(--on-accent)]"
                : "border border-[var(--line)] text-[var(--ink-muted)] hover:border-[var(--accent)]"
            }`}
          >
            {m === "all" ? "All muscles" : m.replace(/_/g, " ")}
          </button>
        ))}
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!customFrom || !customTo) return;
          go({ from: customFrom, to: customTo });
        }}
      >
        <label className="space-y-1 text-sm">
          <span className="text-[var(--ink-muted)]">
            From
            {usesFloor ? <span className="opacity-70"> (default floor {ANALYTICS_FLOOR_DATE})</span> : null}
          </span>
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="block rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-[var(--ink-muted)]">To</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="block rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </label>
        <button
          type="submit"
          className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)]"
        >
          Apply dates
        </button>
      </form>
    </div>
  );
}
