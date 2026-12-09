import Link from "next/link";
import { getAnalyticsDashboard } from "@/lib/analytics/queries";
import { parseDateRange } from "@/lib/analytics/range";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { analyticsExercisePath } from "@/lib/exercises/slugs";
import { workoutPath } from "@/lib/workouts/paths";
import { ProgressChart } from "./ProgressChart";
import { RangeFilter } from "./RangeFilter";
import { VolumeChart } from "./VolumeChart";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; range?: string; muscle?: string }>;
}) {
  const sp = await searchParams;
  const range = parseDateRange(sp);
  const muscle = sp.muscle && sp.muscle !== "all" ? sp.muscle : undefined;

  const result = await tryDb(() =>
    withClient((client) => getAnalyticsDashboard(client, LOCAL_SEED_USER_ID, range, { muscleGroup: muscle })),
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
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 2
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Analytics
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Defaults to <span className="font-medium text-[var(--ink)]">2025 onward</span>; use{" "}
          <span className="font-medium text-[var(--ink)]">All history</span> (or a custom from-date) for earlier
          imports. Charts combine setups per movement — open a detail page to filter incline dumbbell, MAG Short, etc.
        </p>
      </div>

      <RangeFilter from={range.from} to={range.to} preset={range.preset} muscle={muscle ?? "all"} />

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Range" value={rangeLabel} />
            <Stat label="Sessions" value={result.data.sessionCount.toLocaleString()} />
            <Stat label="Volume (lb·reps)" value={result.data.totalVolume.toLocaleString()} />
            <Stat label="Plateaus" value={String(result.data.plateaus.length)} />
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Weekly volume & frequency
            </h2>
            <VolumeChart data={result.data.weekly} />
          </section>

          <section className="space-y-6">
            <div className="space-y-1">
              <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
                Featured progress
              </h2>
              <p className="text-sm text-[var(--ink-muted)]">
                Most-trained movements in this range (all setups combined). Toggle volume on each chart.
              </p>
            </div>
            <div className="grid gap-8 lg:grid-cols-2">
              {result.data.featuredSeries.map((f) => (
                <div key={f.exerciseId} className="border-t border-[var(--line)] pt-4">
                  <ProgressChart title={f.name} data={f.series} />
                  <Link
                    href={analyticsExercisePath(f.exerciseName, { asOf: range.to })}
                    className="mt-2 inline-block text-xs text-[var(--accent)] hover:underline"
                  >
                    Filter setups →
                  </Link>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Browse movements
            </h2>
            <ul className="divide-y divide-[var(--line)]/70">
              {result.data.topMovements.map((m) => (
                <li key={m.exerciseId} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                  <Link
                    href={analyticsExercisePath(m.exerciseName, { asOf: range.to })}
                    className="text-[var(--ink)] hover:text-[var(--accent)]"
                  >
                    {m.exerciseName}
                  </Link>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {m.sessions} sess · {m.setups} setup{m.setups === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Top by volume
            </h2>
            <ul className="divide-y divide-[var(--line)]/70">
              {result.data.frequency.map((f) => (
                <li key={f.exerciseId} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                  <Link
                    href={analyticsExercisePath(f.exerciseName, { asOf: range.to })}
                    className="text-[var(--ink)] hover:text-[var(--accent)]"
                  >
                    {f.exerciseName}
                  </Link>
                  <span className="tabular-nums text-[var(--ink-muted)]">
                    {f.sessions} sess · {f.sets} sets · {f.volume.toLocaleString()} vol
                  </span>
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
                    {r.weightUnit ?? ""}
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
                      {p.weightUnit ?? ""} · recent best {p.recentBest}
                      {p.weightUnit ?? ""}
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
    <div className="border-t border-[var(--line)] pt-3">
      <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-sora)] text-2xl font-semibold text-[var(--ink)]">{value}</p>
    </div>
  );
}
