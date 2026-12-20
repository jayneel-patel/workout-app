import Link from "next/link";
import { listWorkoutsInRange, tryDb } from "@/lib/db/queries";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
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
  const sp = await searchParams;
  const today = todayIso();
  const yearMonth = parseYearMonth(sp.month, today);
  const result = await tryDb(() =>
    listWorkoutsInRange(LOCAL_SEED_USER_ID, monthStartIso(yearMonth), nextMonthStartIso(yearMonth)),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="page-title text-3xl lg:text-4xl">History</h1>
        <p className="page-lede text-sm lg:text-base">
          Published workouts by day. Drafts stay on Train until you publish.
        </p>
        <Link
          href="/workouts/new"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--accent)] hover:underline md:min-h-0"
        >
          + Log a workout manually
        </Link>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load history right now.</p>
      ) : (
        <HistoryCalendar key={yearMonth} yearMonth={yearMonth} today={today} workouts={result.data} />
      )}
    </div>
  );
}
