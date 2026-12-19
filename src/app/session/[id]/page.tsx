import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { listVariantsForExercise } from "@/lib/catalog/ensureExercise";
import { formatDay } from "@/lib/format/date";
import { matchVariantId } from "@/lib/sessions/matchVariant";
import { updateWorkoutExerciseVariant } from "@/lib/sessions/sessionExercises";
import { getActiveSession } from "@/lib/sessions/startSession";
import { workoutPath } from "@/lib/workouts/paths";
import { EditableWorkoutTitle } from "@/components/EditableWorkoutTitle";
import { SessionRunner } from "./SessionRunner";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await tryDb(() =>
    withClient(async (client) => {
      const session = await getActiveSession(client, LOCAL_SEED_USER_ID, id);
      if (!session) return null;
      const variantsByExercise: Record<string, { id: string; name: string }[]> = {};
      const isDraft = session.status === "in_progress" || session.status === "planned";
      for (const ex of session.exercises) {
        if (!variantsByExercise[ex.exerciseId]) {
          const rows = await listVariantsForExercise(client, LOCAL_SEED_USER_ID, ex.exerciseId);
          variantsByExercise[ex.exerciseId] = rows.map((v) => ({ id: v.id, name: v.name }));
        }
        const variants = variantsByExercise[ex.exerciseId] ?? [];
        const matched = matchVariantId(variants, {
          variantId: ex.variantId,
          variantName: ex.variantName,
          originalLabel: ex.originalLabel,
        });
        // Persist inferred setup so the dropdown stays correct after refresh.
        if (isDraft && matched && matched !== ex.variantId) {
          const updated = await updateWorkoutExerciseVariant(
            client,
            LOCAL_SEED_USER_ID,
            session.workoutId,
            ex.workoutExerciseId,
            matched,
          );
          if (updated.ok) {
            ex.variantId = updated.variantId;
            ex.variantName = updated.variantName;
          }
        }
      }
      const { rows: catalogRows } = await client.query<{ id: string; name: string; uses: string }>(
        `SELECT e.id::text, e.canonical_name AS name, count(we.id)::text AS uses
         FROM exercises e
         LEFT JOIN workout_exercises we ON we.exercise_id = e.id
         WHERE e.user_id = $1::uuid AND e.archived_at IS NULL
         GROUP BY e.id
         ORDER BY count(we.id) DESC, lower(e.canonical_name)
         LIMIT 120`,
        [LOCAL_SEED_USER_ID],
      );
      return {
        session,
        variantsByExercise,
        catalog: catalogRows.map((r) => ({ id: r.id, name: r.name, uses: Number(r.uses) })),
      };
    }),
  );

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  const { session, catalog, variantsByExercise } = result.data;
  const historyPath = workoutPath(session.performedOn, session.sessionOrdinal);

  const statusLabel =
    session.status === "in_progress"
      ? "Draft · in progress"
      : session.status === "planned"
        ? "Draft · planned"
        : session.status.replace(/_/g, " ");

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Link href="/session" className="text-sm text-[var(--accent)] hover:underline">
          ← Train
        </Link>
        <EditableWorkoutTitle
          workoutId={session.workoutId}
          initialTitle={session.title ?? session.templateName ?? "Workout"}
        />
        <p className="text-sm text-[var(--ink-muted)]">
          {formatDay(session.performedOn)} · {statusLabel}
          {session.templateName ? ` · ${session.templateName}` : ""}
          {" · "}
          <Link href={historyPath} className="text-[var(--accent)] hover:underline">
            View in history
          </Link>
        </p>
      </div>

      <SessionRunner
        workoutId={session.workoutId}
        status={session.status}
        catalog={catalog}
        exercises={session.exercises.map((ex) => {
          const variants = variantsByExercise[ex.exerciseId] ?? [];
          const variantId =
            matchVariantId(variants, {
              variantId: ex.variantId,
              variantName: ex.variantName,
              originalLabel: ex.originalLabel,
            }) ?? ex.variantId;
          const variantName =
            variants.find((v) => v.id === variantId)?.name ?? ex.variantName;
          return {
            workoutExerciseId: ex.workoutExerciseId,
            exerciseId: ex.exerciseId,
            exerciseName: ex.exerciseName,
            variantId,
            variantName,
            variants,
            supersetGroupId: ex.supersetGroupId,
            defaultSets: ex.defaultSets,
            targetRepsMin: ex.targetRepsMin,
            targetRepsMax: ex.targetRepsMax,
            suggestionLabel: ex.suggestion.label,
            suggestionWeight: ex.suggestion.weight,
            suggestionReps: ex.suggestion.reps,
            sets: ex.sets,
          };
        })}
      />
    </div>
  );
}
