"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { todayIso } from "@/lib/workouts/paths";

type VariantOpt = { id: string; name: string };

type Row = {
  templateExerciseId: string;
  position: number;
  exerciseId: string;
  exerciseName: string;
  variantId: string | null;
  variantName: string | null;
  variants: VariantOpt[];
};

export function SessionSetupForm({
  templateId,
  exercises,
}: {
  templateId: string;
  exercises: Row[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState(todayIso());
  const [status, setStatus] = useState<"in_progress" | "planned">("in_progress");
  const [picks, setPicks] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const ex of exercises) init[ex.templateExerciseId] = ex.variantId ?? "";
    return init;
  });

  function start() {
    setError(null);
    startTransition(async () => {
      const variantOverrides = exercises.map((ex) => ({
        templateExerciseId: ex.templateExerciseId,
        position: ex.position,
        variantId: picks[ex.templateExerciseId] ? picks[ex.templateExerciseId]! : null,
      }));

      const res = await fetch("/api/sessions/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId,
          performedOn: date,
          status,
          variantOverrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to start");
        return;
      }
      if (status === "planned") {
        router.push("/session");
        router.refresh();
        return;
      }
      router.push(data.sessionPath ?? `/session/${data.workoutId}`);
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className="text-[var(--ink-muted)]">Date</span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="block rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)]"
          />
        </label>
        <div className="flex gap-2 pb-0.5">
          <button
            type="button"
            onClick={() => setStatus("in_progress")}
            className={`rounded-md px-3 py-2 text-xs font-medium ${
              status === "in_progress"
                ? "bg-[var(--accent)] text-white"
                : "border border-[var(--line)] text-[var(--ink-muted)]"
            }`}
          >
            Start now
          </button>
          <button
            type="button"
            onClick={() => setStatus("planned")}
            className={`rounded-md px-3 py-2 text-xs font-medium ${
              status === "planned"
                ? "bg-[var(--accent)] text-white"
                : "border border-[var(--line)] text-[var(--ink-muted)]"
            }`}
          >
            Plan only
          </button>
        </div>
      </div>

      <ul className="divide-y divide-[var(--line)]/70">
        {exercises.map((ex) => (
          <li key={ex.templateExerciseId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">
                {ex.position}. {ex.exerciseName}
              </p>
              {ex.variantName ? (
                <p className="text-xs text-[var(--ink-muted)]">Template default · {ex.variantName}</p>
              ) : null}
            </div>
            <select
              value={picks[ex.templateExerciseId] ?? ""}
              onChange={(e) =>
                setPicks((prev) => ({ ...prev, [ex.templateExerciseId]: e.target.value }))
              }
              className="min-w-[12rem] rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              <option value="">Any / undecided</option>
              {ex.variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <button
        type="button"
        disabled={pending}
        onClick={start}
        className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Starting…" : status === "planned" ? "Schedule session" : "Start session"}
      </button>
    </div>
  );
}
