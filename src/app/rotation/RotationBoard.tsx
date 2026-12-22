"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatDay } from "@/lib/format/date";
import type { ActiveRotation } from "@/lib/rotations/rotations";
import { StartSessionButton } from "../templates/StartSessionButton";

export function RotationBoard({
  rotation,
  templates,
}: {
  rotation: ActiveRotation;
  templates: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [addId, setAddId] = useState(templates[0]?.id ?? "");

  function patch(body: Record<string, unknown>) {
    setError(null);
    startTransition(async () => {
      const res = await fetch(`/api/rotations/${rotation.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t update the split");
        return;
      }
      router.refresh();
    });
  }

  function move(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= rotation.steps.length) return;
    const steps = rotation.steps.map((step) => ({ templateId: step.templateId, weekday: step.weekday }));
    const [picked] = steps.splice(index, 1);
    steps.splice(next, 0, picked!);
    patch({ steps });
  }

  function rebuild() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/rotations", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t rebuild the split");
        return;
      }
      router.refresh();
    });
  }

  const cards =
    rotation.mode === "weekday" && rotation.week.length
      ? rotation.week
      : rotation.steps.map((step) => ({
          weekday: step.weekday ?? step.position,
          date: "",
          weekdayName: `Step ${step.position}`,
          label: step.label,
          templateId: step.templateId,
          templateName: step.templateName,
          stepId: step.id,
          isToday: step.position === rotation.currentPosition,
          done: false,
        }));

  return (
    <div className="space-y-8">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
              {rotation.mode === "weekday" ? "This week" : "Rotation"}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Pull a day into a plan. Setups rotate when the same plan has used more than one.
            </p>
          </div>
          <button type="button" className="btn-secondary" disabled={pending} onClick={rebuild}>
            {pending ? "Updating…" : "Rebuild from history"}
          </button>
        </div>

        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((day) => (
            <li
              key={`${day.weekday}-${day.date || day.label}`}
              className={`surface flex flex-col gap-3 px-4 py-4 ${
                day.isToday ? "border-[var(--accent)]" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    {day.weekdayName}
                    {day.date ? ` · ${formatDay(day.date)}` : ""}
                    {day.isToday ? " · Today" : ""}
                  </p>
                  <p className="mt-1 font-medium text-[var(--ink)]">{day.label}</p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {day.done
                      ? "Logged"
                      : day.templateName
                        ? day.templateName
                        : day.label === "Rest"
                          ? "No usual session"
                          : "No matching plan yet"}
                  </p>
                </div>
              </div>
              {day.templateId && !day.done ? (
                <div className="flex flex-wrap gap-2">
                  <StartSessionButton
                    templateId={day.templateId}
                    date={day.date || undefined}
                    variety
                    label={day.isToday ? "Pull into today" : "Pull into this day"}
                  />
                  <StartSessionButton
                    templateId={day.templateId}
                    date={day.date || undefined}
                    status="planned"
                    variety
                    label="Plan"
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
          Order
        </h2>
        <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
          {rotation.steps.map((step, index) => (
            <li key={step.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
              <div>
                <p className="font-medium text-[var(--ink)]">
                  {step.position}. {step.templateName}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {step.exerciseCount === 1 ? "1 exercise" : `${step.exerciseCount} exercises`}
                  {step.weekday != null ? ` · ${step.label}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary !min-h-[44px] px-3 text-sm md:!min-h-0 md:py-2"
                  disabled={pending || index === 0}
                  onClick={() => move(index, -1)}
                >
                  Up
                </button>
                <button
                  type="button"
                  className="btn-secondary !min-h-[44px] px-3 text-sm md:!min-h-0 md:py-2"
                  disabled={pending || index === rotation.steps.length - 1}
                  onClick={() => move(index, 1)}
                >
                  Down
                </button>
                {rotation.mode === "sequence" && step.position !== rotation.currentPosition ? (
                  <button
                    type="button"
                    className="btn-secondary !min-h-[44px] px-3 text-sm md:!min-h-0 md:py-2"
                    disabled={pending}
                    onClick={() => patch({ currentPosition: step.position })}
                  >
                    Make next
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--control)] px-3 text-sm"
            value={addId}
            onChange={(e) => setAddId(e.target.value)}
          >
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-secondary"
            disabled={pending || !addId}
            onClick={() =>
              patch({
                steps: [
                  ...rotation.steps.map((step) => ({ templateId: step.templateId, weekday: step.weekday })),
                  { templateId: addId, weekday: null },
                ],
              })
            }
          >
            Add plan
          </button>
        </div>
      </section>

      <section className="surface space-y-3 p-4">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
          If a session is modified
        </h2>
        <p className="text-sm text-[var(--ink-muted)]">
          Choose whether a changed session still moves the split forward.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={rotation.modifiedWorkoutRule === "advance" ? "btn-primary" : "btn-secondary"}
            disabled={pending}
            onClick={() => patch({ modifiedWorkoutRule: "advance" })}
          >
            Move on
          </button>
          <button
            type="button"
            className={rotation.modifiedWorkoutRule === "repeat" ? "btn-primary" : "btn-secondary"}
            disabled={pending}
            onClick={() => patch({ modifiedWorkoutRule: "repeat" })}
          >
            Repeat that plan
          </button>
        </div>
      </section>

      <p className="text-sm text-[var(--ink-muted)]">
        <Link href="/session" className="text-[var(--accent)] hover:underline">
          Back to Train
        </Link>
      </p>
    </div>
  );
}
