import Link from "next/link";
import { getSeedUserStats, tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const result = await tryDb(() => getSeedUserStats());

  return (
    <div className="space-y-10 lg:space-y-14">
      <section className="relative rounded-[1.25rem] border border-[var(--line)]/80 bg-[color-mix(in_srgb,var(--bg-elevated)_88%,transparent)] px-5 py-8 shadow-[var(--shadow)] backdrop-blur-md sm:px-8 sm:py-10 lg:px-10 lg:py-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[1.25rem]">
          <div className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(10,111,106,0.22),transparent_68%)]" />
          <div className="absolute -bottom-24 left-1/3 h-48 w-72 rounded-full bg-[radial-gradient(circle,rgba(52,84,110,0.12),transparent_70%)]" />
        </div>

        <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)] lg:items-end lg:gap-12">
          <div className="space-y-5">
            <p className="page-title text-5xl sm:text-6xl lg:text-7xl">Workout</p>
            <p className="page-lede text-base lg:text-lg">
              Your log, plans, and progress in one place — start a session when you’re ready.
            </p>
            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap">
              <Link href="/session" className="btn-primary">
                Train today
              </Link>
              <Link href="/analytics" className="btn-secondary">
                See progress
              </Link>
              <Link href="/workouts" className="btn-secondary">
                History
              </Link>
            </div>
          </div>

          {!result.ok ? (
            <div className="text-sm text-[var(--ink-muted)]">
              <p className="font-medium text-[var(--ink)]">Can&apos;t reach your data right now</p>
              <p className="mt-1">Check that the database is running, then refresh.</p>
            </div>
          ) : (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[var(--line)]/80 pt-5 sm:grid-cols-3 lg:grid-cols-2 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
              <Stat label="Workouts" value={result.data.workouts.toLocaleString()} />
              <Stat label="Exercises" value={result.data.exercises.toLocaleString()} />
              <Stat label="Last session" value={formatDay(result.data.lastWorkoutOn)} />
            </dl>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-8">
        <Link href="/templates" className="text-sm font-medium text-[var(--ink)] hover:text-[var(--accent)]">
          Plans
        </Link>
        <Link href="/rotation" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Split
        </Link>
        <Link href="/goals" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Goals
        </Link>
        <Link href="/nutrition" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Food
        </Link>
        <Link href="/import" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Import notes
        </Link>
        <Link href="/onboarding" className="text-sm text-[var(--ink-muted)] hover:text-[var(--accent)]">
          Profile & starting weights
        </Link>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</dt>
      <dd className="mt-1 font-[family-name:var(--font-sora)] text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink)] lg:text-[1.75rem]">
        {value}
      </dd>
    </div>
  );
}
