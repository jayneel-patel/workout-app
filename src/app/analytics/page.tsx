import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { analyticsFloorForUser } from "@/lib/analytics/floor";
import { getAnalyticsDashboard } from "@/lib/analytics/queries";
import { parseDateRange } from "@/lib/analytics/range";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { analyticsExercisePath } from "@/lib/exercises/slugs";
import { workoutPath } from "@/lib/workouts/paths";
import { RangeFilter } from "./RangeFilter";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string; muscle?: string }>;
}) {
  const userId = await requirePageUserId();
  const sp = await searchParams;
  const muscle = sp.muscle && sp.muscle !== "all" ? sp.muscle : undefined;

  const floorResult = await tryDb(() => withClient((client) => analyticsFloorForUser(client, userId)));
  const floor = floorResult.ok ? floorResult.data : null;
  const range = parseDateRange({ ...sp, floor });

  const result = await tryDb(() =>
    withClient((client) => getAnalyticsDashboard(client, userId, range, { muscleGroup: muscle })),
  );

  const rangeLabel =
    range.preset === "since_2025"
      ? "Since 2025"
      : range.preset === "all"
        ? "All history"
        : range.preset === "custom"
          ? `${range.from} → ${range.to}`
          : range.preset;

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Progress</h1>
        <p className="text-sm">
          <Link href="/goals" className="text-[var(--accent)] hover:underline">
            Goals
          </Link>
          {" · "}
          <Link href="/nutrition" className="text-[var(--accent)] hover:underline">
            Food
          </Link>
        </p>
        <p className="page-lede text-sm lg:text-base">
          {floor
            ? "Strength and volume over time. Defaults to 2025 onward. Switch to All history if you want older imports."
            : "Strength and volume over time."}
        </p>
      </div>

      <RangeFilter
        from={range.from}
        to={range.to}
        preset={range.preset}
        muscle={muscle ?? "all"}
        usesFloor={floor != null}
      />

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-3">
            <Stat label="Range" value={rangeLabel} />
            <Stat label="Sessions" value={result.data.sessionCount.toLocaleString()} />
            <Stat label="Plateaus" value={String(result.data.plateaus.length)} />
          </section>

          <section className="space-y-4">
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
                Movements
              </h2>
              <p className="text-sm text-[var(--ink-muted)]">
                Pick a movement to open its charts: strength, volume, frequency, and average sets per workout.
              </p>
            </div>
            <ul className="divide-y divide-[var(--line)]/70">
              {result.data.frequency.map((f) => (
                <li key={f.exerciseId}>
                  <Link
                    href={analyticsExercisePath(f.exerciseName, { asOf: range.to })}
                    className="flex min-h-[52px] flex-wrap items-baseline justify-between gap-2 py-3 text-sm"
                  >
                    <span className="text-[var(--ink)]">{f.exerciseName}</span>
                    <span className="tabular-nums text-[var(--ink-muted)]">
                      {f.sessions} sess · {f.sets} sets
                      {f.sessions > 0 ? ` · ${(f.sets / f.sessions).toFixed(1)} sets/workout` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Recent milestones
            </h2>
            <ul className="divide-y divide-[var(--line)]/70">
              {result.data.recentMilestones.slice(0, 16).map((m) => (
                <li key={`${m.sourceSetId}-${m.type}-${m.value}`} className="py-2 text-sm">
                  <p className="text-[var(--ink)]">
                    {m.exerciseName ? (
                      <Link
                        href={analyticsExercisePath(m.exerciseName, { asOf: range.to })}
                        className="hover:text-[var(--accent)]"
                      >
                        {m.label}
                      </Link>
                    ) : (
                      m.label
                    )}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    <Link href={workoutPath(m.achievedOn)} className="text-[var(--accent)] hover:underline">
                      {m.achievedOn}
                    </Link>
                    {" · "}
                    {m.type.replace(/_/g, " ")}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Current records
            </h2>
            <ul className="divide-y divide-[var(--line)]/70">
              {result.data.currentPrs.slice(0, 20).map((r) => (
                <li key={`${r.setId}-${r.kind}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                  <div>
                    <p className="text-[var(--ink)]">
                      <Link
                        href={analyticsExercisePath(r.exerciseName, { asOf: range.to })}
                        className="hover:text-[var(--accent)]"
                      >
                        {r.exerciseName}
                      </Link>
                      {r.variantName ? ` · ${r.variantName}` : ""}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {r.kind === "e1rm" ? "e1RM (est.)" : r.kind === "weight" ? "Best weight" : "Best reps"} ·{" "}
                      <Link href={workoutPath(r.achievedOn)} className="text-[var(--accent)] hover:underline">
                        {r.achievedOn}
                      </Link>
                    </p>
                  </div>
                  <span className="tabular-nums text-[var(--ink)]">
                    {r.value}
                    {r.weightUnit === "kg" ? "kg" : ""}
                    {r.secondaryValue != null && r.kind === "weight" ? ` × ${r.secondaryValue}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Plateau watch
            </h2>
            {result.data.plateaus.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                No plateaus flagged (needs 42+ days and 3+ sessions since last PR).
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {result.data.plateaus.map((p) => (
                  <li key={`${p.exerciseId}-${p.variantId}-${p.metric}`} className="py-2 text-sm">
                    <p className="text-[var(--ink)]">
                      <Link
                        href={analyticsExercisePath(p.exerciseName, { asOf: range.to })}
                        className="hover:text-[var(--accent)]"
                      >
                        {p.exerciseName}
                      </Link>
                      {p.variantName ? ` · ${p.variantName}` : ""} · {p.metric}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Last PR {p.lastPrOn} ({p.daysSincePr}d / {p.sessionsSincePr} sessions) · best {p.bestValue}
                      {p.weightUnit === "kg" ? "kg" : ""} · recent best {p.recentBest}
                      {p.weightUnit === "kg" ? "kg" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-quiet px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-sora)] text-2xl font-semibold tracking-tight text-[var(--ink)]">
        {value}
      </p>
    </div>
  );
}
