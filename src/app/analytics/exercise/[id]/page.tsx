import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { analyticsFloorForUser } from "@/lib/analytics/floor";
import { getExerciseAnalytics } from "@/lib/analytics/queries";
import { parseDateRange } from "@/lib/analytics/range";
import { withClient } from "@/lib/db/client";
import { resolveExerciseId, tryDb } from "@/lib/db/queries";
import { analyticsExercisePath, exerciseSlug } from "@/lib/exercises/slugs";
import { todayIso, workoutPath } from "@/lib/workouts/paths";
import { DateJump } from "../../../workouts/DateJump";
import { ProgressChart } from "../../ProgressChart";
import { RangeFilter } from "../../RangeFilter";
import { SetupFilter } from "../../SetupFilter";
import { VolumeChart } from "../../VolumeChart";

export const dynamic = "force-dynamic";

export default async function ExerciseAnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    variant?: string;
    asOf?: string;
    from?: string;
    to?: string;
    range?: string;
    allVariants?: string;
    muscle?: string;
    implement?: string;
    angle?: string;
    attachment?: string;
    grip?: string;
  }>;
}) {
  const userId = await requirePageUserId();
  const { id: raw } = await params;
  const sp = await searchParams;
  const variantId = sp.variant ?? null;
  const allVariants = sp.allVariants === "1" || sp.allVariants === "true";
  const floorResult = await tryDb(() => withClient((client) => analyticsFloorForUser(client, userId)));
  const floor = floorResult.ok ? floorResult.data : null;
  const range = parseDateRange({
    from: sp.from,
    to: sp.to ?? sp.asOf,
    range: sp.range,
    floor,
  });
  const asOf = range.to || todayIso();
  const muscle = sp.muscle && sp.muscle !== "all" ? sp.muscle : undefined;
  const implement = sp.implement && sp.implement !== "all" ? sp.implement : undefined;
  const angle = sp.angle && sp.angle !== "all" ? sp.angle : undefined;
  const attachment = sp.attachment && sp.attachment !== "all" ? sp.attachment : undefined;
  const grip = sp.grip && sp.grip !== "all" ? sp.grip : undefined;

  const resolved = await tryDb(() => resolveExerciseId(userId, raw));
  if (!resolved.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{resolved.error}</p>;
  }
  if (!resolved.data) notFound();

  const { id, canonicalName } = resolved.data;
  const slug = exerciseSlug(canonicalName);
  if (raw !== slug) {
    const qs = new URLSearchParams(sp as Record<string, string>);
    redirect(`/analytics/exercise/${slug}${qs.toString() ? `?${qs}` : ""}`);
  }

  const result = await tryDb(() =>
    withClient((client) =>
      getExerciseAnalytics(client, userId, id, allVariants ? null : variantId, {
        range,
        allVariants,
        muscleGroup: muscle,
        implement,
        angle,
        attachment,
        grip,
      }),
    ),
  );

  const baseQs = new URLSearchParams();
  if (allVariants) baseQs.set("allVariants", "1");
  if (muscle) baseQs.set("muscle", muscle);
  if (implement) baseQs.set("implement", implement);
  if (angle) baseQs.set("angle", angle);
  if (attachment) baseQs.set("attachment", attachment);
  if (grip) baseQs.set("grip", grip);
  if (range.preset && range.preset !== "since_2025" && range.preset !== "custom") {
    baseQs.set("range", range.preset);
  } else if (range.preset === "custom") {
    if (range.from) baseQs.set("from", range.from);
    if (range.to) baseQs.set("to", range.to);
  }
  const basePath = `/analytics/exercise/${slug}${baseQs.toString() ? `?${baseQs}` : ""}`;

  const filterSummary = [implement, angle, attachment, grip].filter(Boolean).join(" · ") || "all setups";
  const unit = result.ok && result.data.summary.weightUnit === "kg" ? "kg" : "";

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/analytics" className="text-sm text-[var(--accent)] hover:underline">
          ← Progress
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {canonicalName}
        </h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Combined progress across setups, or filter implement / angle / attachment / grip (e.g. hammer, preacher).
          Currently: <span className="text-[var(--ink)]">{filterSummary}</span>.
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          <Link
            href={`/analytics/exercise/${slug}${(() => {
              const qs = new URLSearchParams(baseQs);
              qs.delete("allVariants");
              const q = qs.toString();
              return q ? `?${q}` : "";
            })()}`}
            className={!allVariants ? "text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--accent)]"}
          >
            Combined (filtered)
          </Link>
          <Link
            href={`/analytics/exercise/${slug}?allVariants=1`}
            className={allVariants ? "text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--accent)]"}
          >
            Split by setup
          </Link>
        </div>
      </div>

      <RangeFilter
        from={range.from}
        to={range.to}
        preset={range.preset}
        basePath={basePath}
        muscle={muscle ?? "all"}
        usesFloor={floor != null}
      />

      {result.ok ? (
        <SetupFilter
          basePath={basePath}
          implement={implement}
          angle={angle}
          attachment={attachment}
          grip={grip}
          implements={result.data.setupOptions.implements}
          angles={result.data.setupOptions.angles}
          attachments={result.data.setupOptions.attachments}
          grips={result.data.setupOptions.grips}
        />
      ) : null}

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Frequency" value={`${result.data.summary.sessions} sessions`} />
            <Stat
              label="Avg sets / workout"
              value={
                result.data.summary.sessions > 0
                  ? (result.data.summary.sets / result.data.summary.sessions).toFixed(1)
                  : "—"
              }
            />
            <Stat
              label="Best weight"
              value={
                result.data.summary.bestWeight != null
                  ? `${result.data.summary.bestWeight}${unit}`
                  : "—"
              }
            />
            <Stat
              label="Best e1RM"
              value={
                result.data.summary.bestE1rm != null ? `${result.data.summary.bestE1rm}${unit}` : "—"
              }
            />
          </section>

          <div className="space-y-2">
            <p className="text-sm text-[var(--ink-muted)]">Jump to a session date</p>
            <DateJump defaultDate={asOf} />
          </div>

          {allVariants ? (
            <div className="space-y-8">
              <p className="text-xs text-[var(--ink-muted)]">
                Each chart is one setup. Absolute loads are not comparable across implements/attachments.
              </p>
              {result.data.variantSeries.map((vs) => (
                <ProgressChart key={vs.variantId ?? vs.label} title={vs.label} data={vs.series} />
              ))}
            </div>
          ) : (
            <ProgressChart title={`${canonicalName} · ${filterSummary}`} data={result.data.series} />
          )}

          <section className="space-y-3">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              Volume, frequency, and average sets
            </h2>
            <VolumeChart data={result.data.weekly} />
          </section>

          <section className="space-y-3">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              Recent sessions
            </h2>
            {result.data.recentSessions.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No sessions in this range.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70 text-sm">
                {result.data.recentSessions.map((s) => (
                  <li key={s.date} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                    <div>
                      <Link href={workoutPath(s.date)} className="text-[var(--accent)] hover:underline">
                        {s.date}
                      </Link>
                      {s.setups.length ? (
                        <p className="text-xs text-[var(--ink-muted)]">{s.setups.slice(0, 3).join(" · ")}</p>
                      ) : null}
                    </div>
                    <span className="tabular-nums text-[var(--ink-muted)]">
                      {s.bestWeight != null ? `${s.bestWeight}${unit}` : "—"}
                      {s.bestE1rm != null ? ` · e1RM ${s.bestE1rm}` : ""}
                      {s.volume != null ? ` · vol ${s.volume}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Records</h2>
            <ul className="divide-y divide-[var(--line)]/70 text-sm">
              {(() => {
                const setupScoped = Boolean(implement || angle || attachment || (!allVariants && variantId));
                const headline = result.data.records.filter((r) => r.kind !== "reps_at_weight");
                const atWeight = result.data.records
                  .filter((r) => r.kind === "reps_at_weight")
                  .slice(0, setupScoped ? 12 : 6);
                return [...headline, ...atWeight].map((r) => {
                  const kindLabel =
                    r.kind === "e1rm"
                      ? "e1RM (est.)"
                      : r.kind === "reps_at_weight"
                        ? "Reps @ weight"
                        : r.kind === "weight"
                          ? "Best weight"
                          : "Best reps";
                  const valueLabel =
                    r.kind === "reps_at_weight" && r.secondaryValue != null
                      ? `${r.value} × ${r.secondaryValue}${r.weightUnit ?? ""}`
                      : `${r.value}${r.weightUnit ?? ""}`;
                  return (
                    <li key={`${r.kind}-${r.setId}`} className="flex justify-between gap-2 py-2">
                      <span className="text-[var(--ink-muted)]">
                        {kindLabel}
                        {r.variantName ? ` · ${r.variantName}` : ""} ·{" "}
                        <Link href={workoutPath(r.achievedOn)} className="text-[var(--accent)] hover:underline">
                          {r.achievedOn}
                        </Link>
                      </span>
                      <span className="tabular-nums text-[var(--ink)]">{valueLabel}</span>
                    </li>
                  );
                });
              })()}
            </ul>
          </section>

          {result.data.plateaus.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                Plateau watch
              </h2>
              <ul className="divide-y divide-[var(--line)]/70 text-sm">
                {result.data.plateaus.map((p) => (
                  <li key={`${p.variantId}-${p.metric}`} className="py-2">
                    <p className="text-[var(--ink)]">
                      {p.variantName ? `${p.variantName} · ` : ""}
                      {p.metric}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Last PR {p.lastPrOn} · {p.daysSincePr}d / {p.sessionsSincePr} sessions · best {p.bestValue}
                      {p.weightUnit ?? ""}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-[var(--line)] pt-3">
      <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-sora)] text-xl font-semibold tabular-nums text-[var(--ink)]">
        {value}
      </p>
    </div>
  );
}
