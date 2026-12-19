import Link from "next/link";
import { listRecentWorkouts, tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { todayIso, workoutPath } from "@/lib/workouts/paths";
import { DateJump } from "./DateJump";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const result = await tryDb(() => listRecentWorkouts());
  const today = todayIso();

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="page-title text-3xl lg:text-4xl">History</h1>
        <p className="page-lede text-sm lg:text-base">
          Published workouts only — drafts stay on Train until you publish.
        </p>
        <Link
          href="/workouts/new"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--accent)] hover:underline md:min-h-0"
        >
          + Log a workout manually
        </Link>
      </div>

      <div className="surface-quiet p-4">
        <DateJump defaultDate={today} />
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load history right now.</p>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">No workouts yet.</p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {result.data.map((w) => {
            const href = workoutPath(w.performedOn, w.sessionOrdinal);
            return (
              <li key={w.id}>
                <Link
                  href={href}
                  className="surface flex min-h-[56px] flex-wrap items-baseline justify-between gap-2 px-4 py-3.5 transition hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--line))] md:min-h-0"
                >
                  <div>
                    <p className="font-[family-name:var(--font-sora)] text-base font-medium tracking-tight text-[var(--ink)]">
                      {formatDay(w.performedOn)}
                      {w.sessionOrdinal > 1 ? ` · #${w.sessionOrdinal}` : ""}
                    </p>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {w.titleRaw ?? "Untitled"}
                      {w.gymName ? ` · ${w.gymName}` : ""}
                    </p>
                  </div>
                  <p className="text-xs tabular-nums text-[var(--ink-muted)]">
                    {w.exerciseCount} {w.exerciseCount === 1 ? "exercise" : "exercises"} · {w.setCount}{" "}
                    {w.setCount === 1 ? "set" : "sets"}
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
