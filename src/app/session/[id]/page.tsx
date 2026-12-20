import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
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

      // Load all variants for this session's exercises in ONE batched query.
      const exerciseIds = [...new Set(session.exercises.map((ex) => ex.exerciseId))];
      const variantsByExercise: Record<string, { id: string; name: string }[]> = {};
      if (exerciseIds.length > 0) {
        const { rows: vRows } = await client.query<{
          id: string;
          exercise_id: string;
          name: string;
        }>(
          `SELECT id::text, exercise_id::text, name
           FROM exercise_variants
           WHERE user_id = $1::uuid AND exercise_id = ANY($2::uuid[])
           ORDER BY lower(name)`,
          [LOCAL_SEED_USER_ID, exerciseIds],
        );
        for (const v of vRows) {
          (variantsByExercise[v.exercise_id] ??= []).push({ id: v.id, name: v.name });
        }
      }

      const isDraft = session.status === "in_progress" || session.status === "planned";
      for (const ex of session.exercises) {
        const variants = variantsByExercise[ex.exerciseId] ?? [];
        const matched = matchVariantId(variants, {
          variantId: ex.variantId,
          variantName: ex.variantName,
          originalLabel: ex.originalLabel,
        });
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
            ex.suggestion = updated.suggestion;
          }
        }
      }

      const { rows: catalogRows } = await client.query<{ id: string; name: string; uses: string }>(
        `SELECT e.id::text, e.canonical_name AS name, count(we.id)::text AS uses
         FROM exercises e
         LEFT JOIN workout_exercises we ON we.exercise_id = e.id AND we.skipped_at IS NULL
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
  const isDraft = session.status === "in_progress" || session.status === "planned";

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
          {isDraft ? (
            <span>History after publish</span>
          ) : (
            <Link href={historyPath} className="text-[var(--accent)] hover:underline">
              View in history
            </Link>
          )}
        </p>
      </div>

      <SessionRunner
        workoutId={session.workoutId}
        status={session.status}
        editingFromStatus={session.editingFromStatus}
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
            defaultSets: ex.defaultSets,
            targetRepsMin: ex.targetRepsMin,
            targetRepsMax: ex.targetRepsMax,
            suggestionLabel: ex.suggestion.label,
            suggestionWeight: ex.suggestion.weight,
            suggestionReps: ex.suggestion.reps,
            recentWeights: ex.suggestion.recentWeights,
            sets: ex.sets,
          };
        })}
      />
    </div>
  );
}
