import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getWorkoutDetail, resolveWorkoutId, tryDb } from "@/lib/db/queries";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { formatDay } from "@/lib/format/date";
import { parseWorkoutParam, workoutPath } from "@/lib/workouts/paths";
import { EditableWorkoutTitle } from "@/components/EditableWorkoutTitle";
import { OpenInTrainButton } from "./OpenInTrainButton";

function displaySetText(raw: string): string {
  return raw.replace(/(\d+(?:\.\d+)?)\s*lb\b/gi, "$1");
}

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
  // Drafts are Train-only until published.
  if (w.status === "planned" || w.status === "in_progress") {
    redirect(`/session/${w.id}`);
  }
  // Old UUID bookmarks → permanent date URL
  if (parsed.kind === "uuid" && canonical !== `/workouts/${raw}`) {
    redirect(canonical);
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
          ← History
        </Link>
        <EditableWorkoutTitle
          workoutId={w.id}
          initialTitle={w.titleRaw ?? "Workout"}
          className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]"
        />
        <p className="text-sm text-[var(--ink-muted)]">
          {formatDay(w.performedOn)}
          {w.sessionOrdinal > 1 ? ` · session ${w.sessionOrdinal}` : ""}
          {w.gymName ? ` · ${w.gymName}` : ""}
        </p>
        <OpenInTrainButton workoutId={w.id} />
      </div>

      <div className="space-y-4">
        {w.exercises.map((ex, idx) => {
          const prevGroup = idx > 0 ? w.exercises[idx - 1]!.supersetGroupId : null;
          const nextGroup = idx < w.exercises.length - 1 ? w.exercises[idx + 1]!.supersetGroupId : null;
          const inSuperset =
            !!ex.supersetGroupId && (ex.supersetGroupId === prevGroup || ex.supersetGroupId === nextGroup);
          const isSupersetStart = inSuperset && ex.supersetGroupId !== prevGroup;
          return (
            <section
              key={ex.id}
              className={`space-y-2 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-4 ${
                inSuperset ? "border-l-[3px] border-l-[var(--accent)]" : ""
              }`}
            >
              {isSupersetStart ? (
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                  Superset
                </p>
              ) : null}
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                {ex.exerciseName}
                {ex.variantName && ex.variantName !== "Default" ? (
                  <span className="font-normal text-[var(--ink-muted)]"> · {ex.variantName}</span>
                ) : null}
              </h2>
              {ex.label && ex.label !== ex.exerciseName ? (
                <p className="text-xs text-[var(--ink-muted)]">As written: {ex.label}</p>
              ) : null}
              <ul className="space-y-1.5 text-sm text-[var(--ink)]">
                {ex.sets
                  .filter((s) => s.segmentIndex === 1)
                  .map((s) => (
                    <li key={`${s.setNumber}-${s.segmentIndex}`} className="tabular-nums">
                      {displaySetText(s.rawSetText)}
                    </li>
                  ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
