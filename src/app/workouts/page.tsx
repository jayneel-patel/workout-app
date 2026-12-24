import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { listWorkoutsInRange, tryDb } from "@/lib/db/queries";
import { foodByDayFromMetrics, monthEndIso } from "@/lib/nutrition/calendarFood";
import { listDailyMetrics } from "@/lib/nutrition/metrics";
import { nutritionEstimate } from "@/lib/nutrition/profile";
import { listTemplates } from "@/lib/templates/templates";
import {
  monthStartIso,
  nextMonthStartIso,
  parseYearMonth,
} from "@/lib/workouts/calendar";
import { todayIso } from "@/lib/workouts/paths";
import { HistoryCalendar } from "./HistoryCalendar";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const userId = await requirePageUserId();
  const sp = await searchParams;
  const today = todayIso();
  const yearMonth = parseYearMonth(sp.month, today);
  const result = await tryDb(() =>
    withClient(async (client) => {
      const workouts = await listWorkoutsInRange(
        userId,
        monthStartIso(yearMonth),
        nextMonthStartIso(yearMonth),
        client,
      );
      const templates = await listTemplates(client, userId);
      const metrics = await listDailyMetrics(
        client,
        userId,
        monthStartIso(yearMonth),
        monthEndIso(yearMonth),
      );
      const estimate = await nutritionEstimate(client, userId, today);
      return {
        workouts,
        templates: templates.map((t) => ({
          id: t.id,
          name: t.name,
          exerciseCount: t.exerciseCount,
        })),
        metrics,
        estimate,
      };
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="page-title text-3xl lg:text-4xl">History</h1>
        <p className="page-lede text-sm lg:text-base">
          Tap a day to see the workout and food for that date.
        </p>
        <Link
          href="/workouts/new"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--accent)] hover:underline md:min-h-0"
        >
          + Log a workout
        </Link>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load history right now.</p>
      ) : (
        <HistoryCalendar
          key={yearMonth}
          yearMonth={yearMonth}
          today={today}
          workouts={result.data.workouts}
          templates={result.data.templates}
          foodByDay={foodByDayFromMetrics(yearMonth, result.data.metrics, result.data.estimate.target)}
          weightUnit={result.data.estimate.weightUnit}
        />
      )}
    </div>
  );
}
