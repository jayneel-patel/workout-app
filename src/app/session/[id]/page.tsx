import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { getActiveSession } from "@/lib/sessions/startSession";
import { workoutPath } from "@/lib/workouts/paths";
import { SessionRunner } from "./SessionRunner";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await tryDb(() =>
    withClient((client) => getActiveSession(client, LOCAL_SEED_USER_ID, id)),
  );

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  const session = result.data;
  const historyPath = workoutPath(session.performedOn, session.sessionOrdinal);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/session" className="text-sm text-[var(--accent)] hover:underline">
          ← Session hub
        </Link>
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Live session
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {session.title ?? session.templateName ?? "Workout"}
        </h1>
        <p className="text-sm text-[var(--ink-muted)]">
          {session.performedOn} · {session.status.replace(/_/g, " ")}
          {session.templateName ? ` · from ${session.templateName}` : ""}
          {" · "}
          <Link href={historyPath} className="text-[var(--accent)] hover:underline">
            history view
          </Link>
        </p>
      </div>

      <SessionRunner
        workoutId={session.workoutId}
        status={session.status}
        exercises={session.exercises.map((ex) => ({
          workoutExerciseId: ex.workoutExerciseId,
          exerciseName: ex.exerciseName,
          variantName: ex.variantName,
          defaultSets: ex.defaultSets,
          targetRepsMin: ex.targetRepsMin,
          targetRepsMax: ex.targetRepsMax,
          suggestionLabel: ex.suggestion.label,
          suggestionWeight: ex.suggestion.weight,
          suggestionReps: ex.suggestion.reps,
          sets: ex.sets,
        }))}
      />
    </div>
  );
}
