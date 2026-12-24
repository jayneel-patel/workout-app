import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { listWorkoutsInRange, tryDb } from "@/lib/db/queries";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { formatDay } from "@/lib/format/date";
import { listGoals } from "@/lib/goals/goals";
import { listDailyMetrics } from "@/lib/nutrition/metrics";
import { nutritionEstimate } from "@/lib/nutrition/profile";
import { listTemplates } from "@/lib/templates/templates";
import {
  monthStartIso,
  nextMonthStartIso,
  parseYearMonth,
} from "@/lib/workouts/calendar";
import { todayIso } from "@/lib/workouts/paths";
import { HistoryCalendar, type DayFood } from "./workouts/HistoryCalendar";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const sp = await searchParams;
  const today = todayIso();
  const yearMonth = parseYearMonth(sp.month, today);

  const result = await tryDb(() =>
    withClient(async (client) => {
      const workouts = await listWorkoutsInRange(
        LOCAL_SEED_USER_ID,
        monthStartIso(yearMonth),
        nextMonthStartIso(yearMonth),
        client,
      );
      const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
      const metrics = await listDailyMetrics(
        client,
        LOCAL_SEED_USER_ID,
        monthStartIso(yearMonth),
        addDaysBefore(nextMonthStartIso(yearMonth)),
      );
      const estimate = await nutritionEstimate(client, LOCAL_SEED_USER_ID, today);
      const goals = await listGoals(client, LOCAL_SEED_USER_ID, { today, foodPhase: estimate.phase });
      const { rows: lastRows } = await client.query<{ performed_on: string | null }>(
        `SELECT max(performed_on)::text AS performed_on
         FROM workouts
         WHERE user_id = $1::uuid
           AND status IN ('historical_unclassified', 'completed_as_prescribed', 'modified', 'supplemental')`,
        [LOCAL_SEED_USER_ID],
      );
      return {
        workouts,
        templates: templates.map((template) => ({
          id: template.id,
          name: template.name,
          exerciseCount: template.exerciseCount,
        })),
        metrics,
        estimate,
        goals: goals.filter((goal) => goal.status === "active").slice(0, 3),
        lastWorkoutOn: lastRows[0]?.performed_on ?? null,
      };
    }),
  );

  const foodByDay: Record<string, DayFood> = {};
  if (result.ok) {
    for (const day of result.data.metrics) {
      foodByDay[day.metricDate] = {
        calories: day.calories,
        weight: day.morningWeight,
        target: result.data.estimate.target,
      };
    }
    if (result.data.estimate.target != null) {
      for (const iso of monthDays(yearMonth)) {
        foodByDay[iso] ??= {
          calories: null,
          weight: null,
          target: result.data.estimate.target,
        };
      }
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <h1 className="page-title text-3xl lg:text-4xl">Today</h1>
          <p className="page-lede text-sm lg:text-base">
            Workouts, food, and goals for the day you pick.
          </p>
        </div>
        <Link href="/session" className="btn-primary">
          Train today
        </Link>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <DashStat
              label="Calorie target"
              value={result.data.estimate.target != null ? `${result.data.estimate.target}` : "Set up Food"}
            />
            <DashStat
              label="Eaten today"
              value={
                result.data.metrics.find((day) => day.metricDate === today)?.calories != null
                  ? `${result.data.metrics.find((day) => day.metricDate === today)!.calories}`
                  : "—"
              }
            />
            <DashStat
              label="Last session"
              value={result.data.lastWorkoutOn ? formatDay(result.data.lastWorkoutOn) : "—"}
            />
            <DashStat label="Active goals" value={`${result.data.goals.length}`} />
          </dl>

          <HistoryCalendar
            key={yearMonth}
            yearMonth={yearMonth}
            today={today}
            workouts={result.data.workouts}
            templates={result.data.templates}
            monthBasePath="/"
            foodByDay={foodByDay}
            weightUnit={result.data.estimate.weightUnit}
          />

          {result.data.goals.length ? (
            <section className="space-y-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Goals</h2>
                <Link href="/goals" className="text-sm text-[var(--accent)] hover:underline">
                  All goals
                </Link>
              </div>
              <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
                {result.data.goals.map((goal) => (
                  <li key={goal.id} className="px-4 py-3 text-sm">
                    <p className="font-medium text-[var(--ink)]">
                      {goal.exerciseName}
                      {goal.variantName ? ` · ${goal.variantName}` : ""}
                    </p>
                    <p className="text-[var(--ink-muted)]">
                      {goal.currentValue != null ? `${goal.currentValue}` : "—"} → {goal.targetValue} lb
                      {goal.targetDate
                        ? ` · by ${formatDay(goal.targetDate)}`
                        : goal.estimatedDate
                          ? ` · aim for ${formatDay(goal.estimatedDate)}`
                          : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <section className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
        <Link href="/nutrition" className="text-sm font-medium text-[var(--ink)] hover:text-[var(--accent)]">
          Food
        </Link>
        <Link href="/goals" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Goals
        </Link>
        <Link href="/rotation" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Split
        </Link>
        <Link href="/exercises" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Exercises
        </Link>
        <Link href="/import" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Import notes
        </Link>
        <Link href="/onboarding" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Profile
        </Link>
        <Link href="/catalog" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Gyms and setups
        </Link>
      </section>
    </div>
  );
}

function DashStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface px-4 py-3">
      <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</dt>
      <dd className="mt-1 font-[family-name:var(--font-sora)] text-xl font-semibold tabular-nums text-[var(--ink)]">{value}</dd>
    </div>
  );
}

function addDaysBefore(iso: string): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function monthDays(yearMonth: string): string[] {
  const start = monthStartIso(yearMonth);
  const end = addDaysBefore(nextMonthStartIso(yearMonth));
  const days: string[] = [];
  let cursor = start;
  while (cursor <= end) {
    days.push(cursor);
    const date = new Date(`${cursor}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    cursor = date.toISOString().slice(0, 10);
  }
  return days;
}
