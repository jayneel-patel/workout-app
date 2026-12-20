"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WorkoutListItem } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import {
  WEEKDAY_LABELS,
  buildMonthCells,
  defaultSelectedDay,
  monthTitle,
  shiftYearMonth,
} from "@/lib/workouts/calendar";
import { workoutPath } from "@/lib/workouts/paths";

export function HistoryCalendar({
  yearMonth,
  today,
  workouts,
}: {
  yearMonth: string;
  today: string;
  workouts: WorkoutListItem[];
}) {
  const byDay = useMemo(() => {
    const map = new Map<string, WorkoutListItem[]>();
    for (const w of workouts) {
      const list = map.get(w.performedOn) ?? [];
      list.push(w);
      map.set(w.performedOn, list);
    }
    return map;
  }, [workouts]);

  const cells = useMemo(() => buildMonthCells(yearMonth), [yearMonth]);
  const [selected, setSelected] = useState(() =>
    defaultSelectedDay(
      yearMonth,
      today,
      workouts.map((w) => w.performedOn),
    ),
  );
  const detailsRef = useRef<HTMLElement>(null);
  const skipScroll = useRef(true);

  useEffect(() => {
    if (skipScroll.current) {
      skipScroll.current = false;
      return;
    }
    detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selected]);

  const selectedWorkouts = byDay.get(selected) ?? [];
  const prevMonth = shiftYearMonth(yearMonth, -1);
  const nextMonth = shiftYearMonth(yearMonth, 1);
  const thisMonth = today.slice(0, 7);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={`/workouts?month=${prevMonth}`}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--line)] text-lg text-[var(--ink)]"
          aria-label="Previous month"
        >
          ‹
        </Link>
        <div className="text-center">
          <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold tracking-tight text-[var(--ink)]">
            {monthTitle(yearMonth)}
          </h2>
          {yearMonth !== thisMonth ? (
            <Link href="/workouts" className="text-xs text-[var(--accent)] hover:underline">
              Back to this month
            </Link>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              {workouts.length} workout{workouts.length === 1 ? "" : "s"}
            </p>
          )}
        </div>
        <Link
          href={`/workouts?month=${nextMonth}`}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--line)] text-lg text-[var(--ink)]"
          aria-label="Next month"
        >
          ›
        </Link>
      </div>

      <div className="surface overflow-hidden p-2 sm:p-3">
        <div className="grid grid-cols-7 gap-1 pb-1">
          {WEEKDAY_LABELS.map((label) => (
            <div
              key={label}
              className="py-1 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--ink-muted)]"
            >
              {label}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell, idx) => {
            if (!cell.iso || cell.day == null) {
              return <div key={`empty-${idx}`} className="min-h-[52px] rounded-xl sm:min-h-[68px]" />;
            }
            const dayWorkouts = byDay.get(cell.iso) ?? [];
            const hasWorkout = dayWorkouts.length > 0;
            const isSelected = selected === cell.iso;
            const isToday = cell.iso === today;
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => setSelected(cell.iso!)}
                aria-pressed={isSelected}
                aria-label={`${formatDay(cell.iso)}${hasWorkout ? `, ${dayWorkouts.length} workout${dayWorkouts.length === 1 ? "" : "s"}` : ", no workout"}`}
                className={`flex min-h-[52px] flex-col items-center justify-start rounded-xl px-0.5 py-1.5 text-center transition sm:min-h-[68px] sm:items-stretch sm:px-1.5 ${
                  isSelected
                    ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]"
                    : hasWorkout
                      ? "bg-[color-mix(in_srgb,var(--accent-soft)_55%,transparent)] hover:bg-[var(--accent-soft)]"
                      : "hover:bg-[var(--control)]"
                }`}
              >
                <span
                  className={`text-sm tabular-nums ${
                    isToday ? "font-semibold text-[var(--accent)]" : "text-[var(--ink)]"
                  }`}
                >
                  {cell.day}
                </span>
                {hasWorkout ? (
                  <>
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[var(--accent)] sm:hidden" />
                    <span className="mt-1 hidden truncate text-[10px] leading-tight text-[var(--ink-muted)] sm:block">
                      {dayWorkouts[0]!.titleRaw ?? "Workout"}
                      {dayWorkouts.length > 1 ? ` +${dayWorkouts.length - 1}` : ""}
                    </span>
                  </>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <section ref={detailsRef} className="scroll-mb-28 space-y-3 pb-2">
        <h3 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
          {formatDay(selected)}
        </h3>
        {selectedWorkouts.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">No published workout on this day.</p>
        ) : (
          <ul className="space-y-2.5">
            {selectedWorkouts.map((w) => (
              <li key={w.id}>
                <Link
                  href={workoutPath(w.performedOn, w.sessionOrdinal)}
                  className="surface flex min-h-[56px] flex-wrap items-baseline justify-between gap-2 px-4 py-3.5 transition hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--line))]"
                >
                  <div>
                    <p className="font-[family-name:var(--font-sora)] text-base font-medium tracking-tight text-[var(--ink)]">
                      {w.titleRaw ?? "Untitled"}
                      {w.sessionOrdinal > 1 ? ` · #${w.sessionOrdinal}` : ""}
                    </p>
                    {w.gymName ? (
                      <p className="text-sm text-[var(--ink-muted)]">{w.gymName}</p>
                    ) : (
                      <p className="text-sm text-[var(--ink-muted)]">Tap to open</p>
                    )}
                  </div>
                  <p className="text-xs tabular-nums text-[var(--ink-muted)]">
                    {w.exerciseCount} {w.exerciseCount === 1 ? "exercise" : "exercises"} · {w.setCount}{" "}
                    {w.setCount === 1 ? "set" : "sets"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
