import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getWorkoutDetail, resolveWorkoutId, tryDb } from "@/lib/db/queries";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { parseWorkoutParam, workoutPath } from "@/lib/workouts/paths";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const parsed = parseWorkoutParam(raw);

  if (parsed.kind === "invalid") notFound();

  const resolved = await tryDb(async () => {
    if (parsed.kind === "uuid") {
      const detail = await getWorkoutDetail(parsed.id);
      return detail ? { detail, canonical: workoutPath(detail.performedOn, detail.sessionOrdinal) } : null;
    }
    const workoutId = await resolveWorkoutId(LOCAL_SEED_USER_ID, parsed.performedOn, parsed.sessionOrdinal);
    if (!workoutId) return null;
    const detail = await getWorkoutDetail(workoutId);
    return detail
      ? { detail, canonical: workoutPath(detail.performedOn, detail.sessionOrdinal) }
      : null;
  });

  if (!resolved.ok) {
    return (
      <div className="space-y-4">
        <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
          ← Workouts
        </Link>
        <p className="text-sm text-[var(--ink-muted)]">{resolved.error}</p>
      </div>
    );
  }
  if (!resolved.data) notFound();

  const { detail: w, canonical } = resolved.data;
  // Old UUID bookmarks → permanent date URL
  if (parsed.kind === "uuid" && canonical !== `/workouts/${raw}`) {
    redirect(canonical);
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
          ← Workouts
        </Link>
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          {w.originalDateText}
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {w.performedOn}
          {w.sessionOrdinal > 1 ? ` · session ${w.sessionOrdinal}` : ""}
          {w.titleRaw ? ` · ${w.titleRaw}` : ""}
        </h1>
        <p className="font-mono text-[11px] text-[var(--ink-muted)]">{canonical}</p>
        {(w.gymName || (w.locationRaw && w.locationRaw.length > 0)) && (
          <p className="text-sm text-[var(--ink-muted)]">
            {w.gymName ?? "Unmapped location"}
            {w.locationRaw?.length ? ` · raw: ${w.locationRaw.join(", ")}` : ""}
          </p>
        )}
      </div>

      <div className="space-y-8">
        {w.exercises.map((ex) => (
          <section key={ex.id} className="space-y-2 border-t border-[var(--line)] pt-4">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              {ex.exerciseName}
              {ex.variantName && ex.variantName !== "Default" ? (
                <span className="font-normal text-[var(--ink-muted)]"> · {ex.variantName}</span>
              ) : null}
            </h2>
            {ex.label && ex.label !== ex.exerciseName ? (
              <p className="text-xs text-[var(--ink-muted)]">As logged: {ex.label}</p>
            ) : null}
            <ul className="space-y-1 font-mono text-sm text-[var(--ink-muted)]">
              {ex.sets
                .filter((s) => s.segmentIndex === 1)
                .map((s) => (
                  <li key={`${s.setNumber}-${s.segmentIndex}`}>
                    <span className="text-[var(--ink)]">{s.rawSetText}</span>
                    {s.segmentKind !== "main" ? (
                      <span className="ml-2 text-xs">({s.segmentKind})</span>
                    ) : null}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
