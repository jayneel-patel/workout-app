import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getWorkoutDetail, resolveWorkoutId, tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { parseWorkoutParam, workoutPath } from "@/lib/workouts/paths";
import { EditableWorkoutTitle } from "@/components/EditableWorkoutTitle";
import { DeleteWorkoutButton } from "./DeleteWorkoutButton";
import { OpenInTrainButton } from "./OpenInTrainButton";

function displaySetText(raw: string): string {
  return raw.replace(/(\d+(?:\.\d+)?)\s*lb\b/gi, "$1");
}

function formatLoggedSegment(s: {
  weightLogged: number | null;
  reps: number | null;
  rawSetText: string;
}): string {
  if (s.weightLogged != null || s.reps != null) {
    const weight = s.weightLogged != null ? String(s.weightLogged) : "BW";
    const reps = s.reps != null ? String(s.reps) : "—";
    return `${weight} x ${reps}`;
  }
  return displaySetText(s.rawSetText);
}

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requirePageUserId();
  const { id: raw } = await params;
  const parsed = parseWorkoutParam(raw);

  if (parsed.kind === "invalid") notFound();

  const resolved = await tryDb(async () => {
    if (parsed.kind === "uuid") {
      const detail = await getWorkoutDetail(parsed.id, userId);
      return detail ? { detail, canonical: workoutPath(detail.performedOn, detail.sessionOrdinal) } : null;
    }
    const workoutId = await resolveWorkoutId(userId, parsed.performedOn, parsed.sessionOrdinal);
    if (!workoutId) return null;
    const detail = await getWorkoutDetail(workoutId, userId);
    return detail
      ? { detail, canonical: workoutPath(detail.performedOn, detail.sessionOrdinal) }
      : null;
  });

  if (!resolved.ok) {
    return (
      <div className="space-y-4">
        <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
          ← History
        </Link>
        <p className="text-sm text-[var(--ink-muted)]">{resolved.error}</p>
      </div>
    );
  }
  if (!resolved.data) {
    if (parsed.kind === "date") {
      return (
        <div className="space-y-4">
          <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
            ← History
          </Link>
          <h1 className="page-title text-3xl">No workout on this date</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Nothing published for {formatDay(parsed.performedOn)}
            {parsed.sessionOrdinal > 1 ? ` · session ${parsed.sessionOrdinal}` : ""}. You can log one
            for this day, or plan it from the History calendar.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/workouts/new?date=${parsed.performedOn}&month=${parsed.performedOn.slice(0, 7)}`}
              className="btn-primary"
            >
              Add a workout
            </Link>
            <Link
              href={`/workouts?month=${parsed.performedOn.slice(0, 7)}`}
              className="btn-secondary"
            >
              Back to History
            </Link>
          </div>
        </div>
      );
    }
    notFound();
  }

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
        <div className="flex flex-wrap gap-2">
          <OpenInTrainButton workoutId={w.id} />
          <DeleteWorkoutButton workoutId={w.id} />
        </div>
        <Link href={`/session/${w.id}/feedback`} className="inline-block text-sm text-[var(--accent)] hover:underline">
          How it felt
        </Link>
      </div>

      <div className="space-y-4">
        {w.exercises.map((ex) => {
          const bySet = new Map<number, typeof ex.sets>();
          for (const s of ex.sets) {
            const list = bySet.get(s.setNumber) ?? [];
            list.push(s);
            bySet.set(s.setNumber, list);
          }
          const grouped = [...bySet.entries()].sort((a, b) => a[0] - b[0]);

          return (
            <section
              key={ex.id}
              className="space-y-2 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-4"
            >
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                {ex.exerciseName}
                {ex.variantName && ex.variantName !== "Default" ? (
                  <span className="font-normal text-[var(--ink-muted)]"> · {ex.variantName}</span>
                ) : null}
              </h2>
              {ex.label && ex.label !== ex.exerciseName ? (
                <p className="text-xs text-[var(--ink-muted)]">As written: {ex.label}</p>
              ) : null}
              {ex.cardio.length ? (
                <ul className="space-y-1.5 text-sm text-[var(--ink)]">
                  {ex.cardio.map((line) => (
                    <li key={line} className="tabular-nums">
                      {line}
                    </li>
                  ))}
                </ul>
              ) : null}
              <ul className="space-y-1.5 text-sm text-[var(--ink)]">
                {grouped.map(([setNum, segs]) => {
                  const main = segs.find((s) => s.segmentIndex === 1) ?? segs[0];
                  const extras = segs.filter((s) => s !== main);
                  const importedWholeLine =
                    extras.length > 0 && extras.every((s) => s.rawSetText === main?.rawSetText);
                  return (
                    <li key={setNum} className="tabular-nums">
                      <span className="text-[var(--ink-muted)]">{setNum}. </span>
                      {displaySetText(main?.rawSetText ?? "")}
                      {extras.length > 0 && !importedWholeLine ? (
                        <span className="text-[var(--ink-muted)]">
                          {" "}
                          {extras
                            .map((s) => `/ ${formatLoggedSegment(s)}`)
                            .join(" ")}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
