import Link from "next/link";
import { listRecentWorkouts, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function WorkoutsPage() {
  const result = await tryDb(() => listRecentWorkouts());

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
          Recent sessions from your imported notes. Open one to see exercises and sets.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">No workouts yet.</p>
      ) : (
        <ul className="divide-y divide-[var(--line)]/80">
          {result.data.map((w) => (
            <li key={w.id}>
              <Link
                href={`/workouts/${w.id}`}
                className="flex flex-wrap items-baseline justify-between gap-2 py-3 transition hover:text-[var(--accent)]"
              >
                <div>
                  <p className="font-[family-name:var(--font-sora)] text-base font-medium text-[var(--ink)]">
                    {w.performedOn}
                  </p>
                  <p className="text-sm text-[var(--ink-muted)]">
                    {w.titleRaw ?? "Untitled"}
                    {w.gymName ? ` · ${w.gymName}` : ""}
                  </p>
                </div>
                <p className="text-xs tabular-nums text-[var(--ink-muted)]">
                  {w.exerciseCount} exercises · {w.setCount} segments
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
