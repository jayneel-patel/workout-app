"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WorkoutListItem } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { macroLine, type DayFood } from "@/lib/nutrition/calendarFood";
import {
  WEEKDAY_LABELS,
  buildMonthCells,
  defaultSelectedDay,
  monthTitle,
  shiftYearMonth,
} from "@/lib/workouts/calendar";
import { workoutPath } from "@/lib/workouts/paths";

type PlanOpt = { id: string; name: string; exerciseCount: number };

export type { DayFood };

function isDraft(status?: string) {
  return status === "planned" || status === "in_progress";
}

export function HistoryCalendar({
  yearMonth,
  today,
  workouts,
  templates,
  monthBasePath = "/workouts",
  foodByDay,
  weightUnit = "lb",
  initialDay,
  selectDatePath,
}: {
  yearMonth: string;
  today: string;
  workouts: WorkoutListItem[];
  templates: PlanOpt[];
  monthBasePath?: string;
  foodByDay?: Record<string, DayFood>;
  weightUnit?: "lb" | "kg";
  initialDay?: string;
  selectDatePath?: string;
}) {
  const router = useRouter();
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
    initialDay && initialDay.startsWith(yearMonth)
      ? initialDay
      : defaultSelectedDay(
          yearMonth,
          today,
          workouts.map((w) => w.performedOn),
        ),
  );
  const [planning, setPlanning] = useState(false);
  const detailsRef = useRef<HTMLElement>(null);
  const skipScroll = useRef(true);

  useEffect(() => {
    if (skipScroll.current) {
      skipScroll.current = false;
      return;
    }
    detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selected, planning]);

  const selectedItems = byDay.get(selected) ?? [];
  const published = selectedItems.filter((w) => !isDraft(w.status));
  const drafts = selectedItems.filter((w) => isDraft(w.status));
  const prevMonth = shiftYearMonth(yearMonth, -1);
  const nextMonth = shiftYearMonth(yearMonth, 1);
  const thisMonth = today.slice(0, 7);
  const canStartNow = selected === today;
  const hasPublished = published.length > 0;
  const canPlan = !hasPublished && drafts.length === 0;
  const isPast = selected < today;
  const addHref = `/workouts/new?date=${selected}&month=${yearMonth}`;
  const monthHref = (month: string) => (monthBasePath === "/" ? `/?month=${month}` : `${monthBasePath}?month=${month}`);
  const thisMonthHref = monthBasePath;
  const selectedFood = foodByDay?.[selected];

  function setupHref(templateId: string, status: "planned" | "in_progress") {
    const qs = new URLSearchParams({
      templateId,
      date: selected,
      status,
      from: "calendar",
      month: yearMonth,
    });
    return `/session/setup?${qs.toString()}`;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={monthHref(prevMonth)}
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
            <Link href={thisMonthHref} className="text-xs text-[var(--accent)] hover:underline">
              Back to this month
            </Link>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              {workouts.length} session{workouts.length === 1 ? "" : "s"}
            </p>
          )}
        </div>
        <Link
          href={monthHref(nextMonth)}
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
            const dayItems = byDay.get(cell.iso) ?? [];
            const dayPublished = dayItems.filter((w) => !isDraft(w.status));
            const dayDrafts = dayItems.filter((w) => isDraft(w.status));
            const hasPublishedDay = dayPublished.length > 0;
            const hasDraftDay = dayDrafts.length > 0;
            const isSelected = selected === cell.iso;
            const isToday = cell.iso === today;
            const dayFood = foodByDay?.[cell.iso];
            const labelBits = [
              hasPublishedDay ? `${dayPublished.length} workout${dayPublished.length === 1 ? "" : "s"}` : null,
              hasDraftDay ? "planned" : null,
              dayFood?.calories != null ? `${dayFood.calories} kcal` : dayFood?.target != null ? `about ${dayFood.target} kcal` : null,
            ].filter(Boolean);
            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => {
                  setSelected(cell.iso!);
                  setPlanning(false);
                  if (selectDatePath) {
                    router.push(`${selectDatePath}?date=${cell.iso}&month=${yearMonth}`);
                  }
                }}
                aria-pressed={isSelected}
                aria-label={`${formatDay(cell.iso)}${labelBits.length ? `, ${labelBits.join(", ")}` : ", no workout"}`}
                className={`flex min-h-[52px] flex-col items-center justify-start rounded-xl px-0.5 py-1.5 text-center transition sm:min-h-[68px] sm:items-stretch sm:px-1.5 ${
                  isSelected
                    ? "bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]"
                    : hasPublishedDay
                      ? "bg-[color-mix(in_srgb,var(--accent-soft)_55%,transparent)] hover:bg-[var(--accent-soft)]"
                      : hasDraftDay
                        ? "border border-dashed border-[var(--accent)]/50 hover:bg-[var(--control)]"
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
                {hasPublishedDay ? (
                  <>
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[var(--accent)] sm:hidden" />
                    <span className="mt-1 hidden truncate text-[10px] leading-tight text-[var(--ink-muted)] sm:block">
                      {dayPublished[0]!.titleRaw ?? "Workout"}
                      {dayPublished.length > 1 ? ` +${dayPublished.length - 1}` : ""}
                    </span>
                  </>
                ) : hasDraftDay ? (
                  <>
                    <span className="mt-1 h-1.5 w-1.5 rounded-full border border-[var(--accent)] sm:hidden" />
                    <span className="mt-1 hidden truncate text-[10px] leading-tight text-[var(--accent)] sm:block">
                      {dayDrafts[0]?.status === "in_progress" ? "Draft" : "Planned"}
                    </span>
                  </>
                ) : null}
                {dayFood?.calories != null || dayFood?.target != null ? (
                  <span className="mt-0.5 hidden truncate text-[10px] leading-tight text-[var(--ink-muted)] sm:block">
                    {dayFood.calories != null ? `${dayFood.calories}` : `~${dayFood.target}`}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <section ref={detailsRef} className="scroll-mb-28 space-y-4 pb-2">
        <h3 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
          {formatDay(selected)}
        </h3>

        {published.length > 0 ? (
          <ul className="space-y-2.5">
            {published.map((w) => (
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
                    <p className="text-sm text-[var(--ink-muted)]">{w.gymName ?? "Tap to open"}</p>
                  </div>
                  <p className="text-xs tabular-nums text-[var(--ink-muted)]">
                    {w.cardioSummary && w.setCount === 0
                      ? w.cardioSummary
                      : `${w.exerciseCount} ${w.exerciseCount === 1 ? "exercise" : "exercises"} · ${w.setCount} ${
                          w.setCount === 1 ? "set" : "sets"
                        }`}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {drafts.length > 0 ? (
          <ul className="space-y-2.5">
            {drafts.map((w) => (
              <li key={w.id}>
                <Link
                  href={`/session/${w.id}`}
                  className="surface-quiet flex min-h-[56px] flex-wrap items-center justify-between gap-2 px-4 py-3.5"
                >
                  <div>
                    <p className="font-medium text-[var(--ink)]">{w.titleRaw ?? "Untitled"}</p>
                    <p className="text-xs text-[var(--accent)]">
                      {w.status === "in_progress" ? "Draft · in progress" : "Planned"}
                    </p>
                  </div>
                  <span className="text-sm text-[var(--accent)]">Open in Train</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {published.length === 0 && drafts.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">Nothing logged for this day yet.</p>
        ) : null}

        {foodByDay ? (
          <Link
            href={`/nutrition?date=${selected}`}
            className="surface flex min-h-[56px] flex-wrap items-baseline justify-between gap-2 px-4 py-3.5 transition hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--line))]"
          >
            <div>
              <p className="font-[family-name:var(--font-sora)] text-base font-medium tracking-tight text-[var(--ink)]">
                Food
              </p>
              <p className="text-sm text-[var(--ink-muted)]">
                {selectedFood?.target != null
                  ? `Target ${selectedFood.target} kcal${
                      selected > today || (selected < today && selectedFood.calories == null) ? " · estimated" : ""
                    }`
                  : "Set up Food to see a calorie target"}
              </p>
            </div>
            <p className="text-xs tabular-nums text-[var(--ink-muted)]">
              {selectedFood?.calories != null ? `${selectedFood.calories} kcal logged` : "No calories logged"}
              {selectedFood && macroLine(selectedFood) ? ` · ${macroLine(selectedFood)}` : ""}
              {selectedFood?.weight != null ? ` · ${selectedFood.weight} ${weightUnit}` : ""}
            </p>
          </Link>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {canPlan && !isPast ? (
            <button type="button" onClick={() => setPlanning((v) => !v)} className="btn-primary">
              {planning ? "Hide plans" : "Plan a workout"}
            </button>
          ) : null}
          <Link href={addHref} className={isPast || !canPlan ? "btn-primary" : "btn-secondary"}>
            Add a workout
          </Link>
          {canPlan && isPast ? (
            <button type="button" onClick={() => setPlanning((v) => !v)} className="btn-secondary">
              {planning ? "Hide plans" : "Plan a workout"}
            </button>
          ) : null}
        </div>

        {planning && canPlan ? (
          <div className="space-y-2">
            <p className="text-sm text-[var(--ink-muted)]">
              Pick a plan for {formatDay(selected)}. You can still change moves before you save it.
            </p>
            {templates.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                No plans yet.{" "}
                <Link href="/templates/new" className="text-[var(--accent)] hover:underline">
                  Create one
                </Link>
                .
              </p>
            ) : (
              <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
                {templates.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium text-[var(--ink)]">{t.name}</p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {t.exerciseCount === 1 ? "1 exercise" : `${t.exerciseCount} exercises`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {canStartNow ? (
                        <Link href={setupHref(t.id, "in_progress")} className="btn-secondary !min-h-[40px] px-3 text-sm">
                          Start
                        </Link>
                      ) : null}
                      <Link href={setupHref(t.id, "planned")} className="btn-primary !min-h-[40px] px-3 text-sm">
                        Schedule
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}
