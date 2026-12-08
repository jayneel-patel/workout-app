import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getExerciseAnalytics } from "@/lib/analytics/queries";
import { parseDateRange } from "@/lib/analytics/range";
import { withClient } from "@/lib/db/client";
import { resolveExerciseId, tryDb } from "@/lib/db/queries";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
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
  }>;
}) {
  const { id: raw } = await params;
  const sp = await searchParams;
  const variantId = sp.variant ?? null;
  const allVariants = sp.allVariants === "1" || sp.allVariants === "true";
  const range = parseDateRange({
    from: sp.from,
    to: sp.to ?? sp.asOf,
    range: sp.range,
  });
  const asOf = range.to || todayIso();
  const muscle = sp.muscle && sp.muscle !== "all" ? sp.muscle : undefined;
  const implement = sp.implement && sp.implement !== "all" ? sp.implement : undefined;
  const angle = sp.angle && sp.angle !== "all" ? sp.angle : undefined;
  const attachment = sp.attachment && sp.attachment !== "all" ? sp.attachment : undefined;

  const resolved = await tryDb(() => resolveExerciseId(LOCAL_SEED_USER_ID, raw));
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
      getExerciseAnalytics(client, LOCAL_SEED_USER_ID, id, allVariants ? null : variantId, {
        range,
        allVariants,
        muscleGroup: muscle,
        implement,
        angle,
        attachment,
      }),
    ),
  );

  const baseQs = new URLSearchParams();
  if (allVariants) baseQs.set("allVariants", "1");
  if (muscle) baseQs.set("muscle", muscle);
  if (implement) baseQs.set("implement", implement);
  if (angle) baseQs.set("angle", angle);
  if (attachment) baseQs.set("attachment", attachment);
  const basePath = `/analytics/exercise/${slug}${baseQs.toString() ? `?${baseQs}` : ""}`;

  const filterSummary = [implement, angle, attachment].filter(Boolean).join(" · ") || "all setups";

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/analytics" className="text-sm text-[var(--accent)] hover:underline">
          ← Analytics
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {canonicalName}
        </h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Graph this movement, or filter by setup (implement / angle / attachment). Technique-distinct curls stay
          separate exercises (Hammer / Preacher / Bayesian). Currently:{" "}
          <span className="text-[var(--ink)]">{filterSummary}</span>.
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          <Link
            href={analyticsExercisePath(canonicalName, { asOf })}
            className={!allVariants ? "text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--accent)]"}
          >
            Combined (filtered)
          </Link>
          <Link
            href={`/analytics/exercise/${slug}?allVariants=1`}
            className={allVariants ? "text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--accent)]"}
          >
            Split by setup (labelled)
          </Link>
        </div>
      </div>

      <RangeFilter
        from={range.from}
        to={range.to}
        preset={range.preset}
        basePath={basePath}
        muscle={muscle ?? "all"}
      />

      {result.ok ? (
        <SetupFilter
          basePath={basePath}
          implement={implement}
          angle={angle}
          attachment={attachment}
          implements={result.data.setupOptions.implements}
          angles={result.data.setupOptions.angles}
          attachments={result.data.setupOptions.attachments}
        />
      ) : null}

      <div className="space-y-2">
        <p className="text-sm text-[var(--ink-muted)]">Jump to a session date</p>
        <DateJump defaultDate={asOf} />
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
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
              Weekly volume
            </h2>
            <VolumeChart data={result.data.weekly} />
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
                const shown = [...headline, ...atWeight];
                return shown.map((r) => {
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
        </>
      )}
    </div>
  );
}
