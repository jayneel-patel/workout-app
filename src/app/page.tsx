import Link from "next/link";
import { getSeedUserStats, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const result = await tryDb(() => getSeedUserStats());

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Your log
        </p>
        <h1 className="max-w-xl font-[family-name:var(--font-sora)] text-4xl font-semibold leading-tight tracking-tight text-[var(--ink)] sm:text-5xl">
          Workout
        </h1>
        <p className="max-w-lg text-base leading-relaxed text-[var(--ink-muted)]">
          Notes imported, catalog cleaned, progress charted (defaults to 2025+). Start a live session from a template
          with first-set suggestions, or filter setups on analytics.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href="/session"
            className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white shadow-[var(--shadow)] transition hover:bg-[var(--accent-deep)]"
          >
            Session
          </Link>
          <Link
            href="/analytics"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            Analytics
          </Link>
          <Link
            href="/templates"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            Templates
          </Link>
          <Link
            href="/onboarding"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            Onboarding
          </Link>
          <Link
            href="/workouts/new"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            New workout
          </Link>
          <Link
            href="/workouts"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            History
          </Link>
          <Link
            href="/exercises"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
          >
            Exercises
          </Link>
        </div>
      </section>

      {!result.ok ? (
        <div className="rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] p-5 text-sm text-[var(--ink-muted)]">
          <p className="font-medium text-[var(--ink)]">Database offline</p>
          <p className="mt-1">
            Start local Postgres with <code className="text-[var(--accent-deep)]">npm run db:up</code>, then refresh.
          </p>
          <p className="mt-2 text-xs opacity-80">{result.error}</p>
        </div>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Workouts" value={result.data.workouts.toLocaleString()} />
          <Stat label="Set segments" value={result.data.sets.toLocaleString()} />
          <Stat label="Exercises" value={result.data.exercises.toLocaleString()} />
          <Stat
            label="Last session"
            value={result.data.lastWorkoutOn ?? "—"}
            hint={`${result.data.batches} committed batches`}
          />
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="border-t border-[var(--line)] bg-transparent pt-4">
      <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-2 font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-[var(--ink-muted)]">{hint}</p> : null}
    </div>
  );
}
