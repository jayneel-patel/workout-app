import Link from "next/link";
import { listRecentWorkouts, tryDb } from "@/lib/db/queries";
import { todayIso, workoutPath } from "@/lib/workouts/paths";
import { DateJump } from "./DateJump";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const result = await tryDb(() => listRecentWorkouts());
  const today = todayIso();

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          History
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Workouts
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Sessions are addressed by date (<span className="font-mono text-xs">/workouts/{today}</span>) so you can
          search or type them by hand. A second session the same day uses{" "}
          <span className="font-mono text-xs">-2</span>.
        </p>
        <Link
          href="/workouts/new"
          className="inline-block text-sm font-medium text-[var(--accent)] hover:underline"
        >
          + New workout
        </Link>
      </div>

      <DateJump defaultDate={today} />

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">No workouts yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]/80">
          {result.data.map((w) => {
            const href = workoutPath(w.performedOn, w.sessionOrdinal);
            return (
              <li key={w.id}>
                <Link
                  href={href}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-3 transition hover:text-[var(--accent)]"
                >
                  <div>
                    <p className="font-[family-name:var(--font-sora)] text-base font-medium text-[var(--ink)]">
                      {w.performedOn}
                      {w.sessionOrdinal > 1 ? ` · #${w.sessionOrdinal}` : ""}
                    </p>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {w.titleRaw ?? "Untitled"}
                      {w.gymName ? ` · ${w.gymName}` : ""}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">{href}</p>
                  </div>
                  <p className="text-xs tabular-nums text-[var(--ink-muted)]">
                    {w.exerciseCount} exercises · {w.setCount} segments
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
