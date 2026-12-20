import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { listVariantsForExercise } from "@/lib/catalog/ensureExercise";
import { getTemplate } from "@/lib/templates/templates";
import { isIsoDate, todayIso } from "@/lib/workouts/paths";
import { SessionSetupForm } from "./SessionSetupForm";

export const dynamic = "force-dynamic";

export default async function SessionSetupPage({
  searchParams,
}: {
  searchParams: Promise<{
    templateId?: string;
    date?: string;
    status?: string;
    from?: string;
    month?: string;
  }>;
}) {
  const sp = await searchParams;
  const templateId = sp.templateId;
  if (!templateId) notFound();
  const defaultDate = sp.date && isIsoDate(sp.date) ? sp.date : todayIso();
  const defaultStatus = sp.status === "planned" ? "planned" : "in_progress";
  const returnPath =
    sp.from === "calendar"
      ? `/workouts?month=${sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : defaultDate.slice(0, 7)}`
      : null;

  const result = await tryDb(() =>
    withClient(async (client) => {
      const template = await getTemplate(client, LOCAL_SEED_USER_ID, templateId);
      if (!template) return null;
      const variants: Record<
        string,
        { id: string; name: string; implement: string | null; angle: string | null }[]
      > = {};
      for (const ex of template.exercises) {
        if (variants[ex.exerciseId]) continue;
        variants[ex.exerciseId] = await listVariantsForExercise(client, LOCAL_SEED_USER_ID, ex.exerciseId);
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
        template,
        variants,
        catalog: catalogRows.map((r) => ({ id: r.id, name: r.name, uses: Number(r.uses) })),
      };
    }),
  );

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  const { template, variants, catalog } = result.data;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href={returnPath ?? "/templates"}
          className="text-sm text-[var(--accent)] hover:underline"
        >
          {returnPath ? "← History" : "← Plans"}
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {template.name}
        </h1>
        <p className="max-w-md text-sm text-[var(--ink-muted)]">
          Add or remove moves for this day, pick setups if you want, then start or schedule — you can still change
          the plan mid-workout.
        </p>
      </div>

      <SessionSetupForm
        templateId={template.id}
        defaultDate={defaultDate}
        defaultStatus={defaultStatus}
        returnPath={returnPath}
        catalog={catalog}
        exercises={template.exercises.map((ex) => ({
          templateExerciseId: ex.id,
          position: ex.position,
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName,
          variantId: ex.variantId,
          variantName: ex.variantName,
          variants: variants[ex.exerciseId] ?? [],
          defaultSets: ex.defaultSets,
          targetRepsMin: ex.targetRepsMin,
          targetRepsMax: ex.targetRepsMax,
        }))}
      />
    </div>
  );
}
