import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listPickerExercises } from "@/lib/catalog/pickerCatalog";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { listVariantsForExercise } from "@/lib/catalog/ensureExercise";
import { suggestRotationVariety } from "@/lib/rotations/variety";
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
    variety?: string;
  }>;
}) {
  const userId = await requirePageUserId();
  const sp = await searchParams;
  const templateId = sp.templateId;
  if (!templateId) notFound();
  const defaultDate = sp.date && isIsoDate(sp.date) ? sp.date : todayIso();
  const defaultStatus = sp.status === "planned" ? "planned" : "in_progress";
  const useVariety = sp.variety === "1";
  const returnPath =
    sp.from === "calendar"
      ? `/workouts?month=${sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : defaultDate.slice(0, 7)}`
      : null;

  const result = await tryDb(() =>
    withClient(async (client) => {
      const template = await getTemplate(client, userId, templateId);
      if (!template) return null;
      const variants: Record<
        string,
        { id: string; name: string; implement: string | null; angle: string | null }[]
      > = {};
      for (const ex of template.exercises) {
        if (variants[ex.exerciseId]) continue;
        variants[ex.exerciseId] = await listVariantsForExercise(client, userId, ex.exerciseId);
      }
      const variety = useVariety
        ? await suggestRotationVariety(client, userId, template.id, template.name)
        : [];
      return {
        template,
        variants,
        variety,
        catalog: await listPickerExercises(client, userId),
      };
    }),
  );

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  const { template, variants, catalog, variety } = result.data;
  const varietyByExercise = new Map(variety.map((choice) => [choice.exerciseId, choice]));
  const varietyNotes = variety
    .filter((choice) => template.exercises.some((ex) => ex.exerciseId === choice.exerciseId))
    .map((choice) =>
      choice.previousVariantName
        ? `${choice.variantName} instead of ${choice.previousVariantName}`
        : choice.variantName,
    );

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
        setupNote={
          varietyNotes.length
            ? `This pull rotates setups you have used before: ${varietyNotes.slice(0, 3).join("; ")}.`
            : null
        }
        exercises={template.exercises.map((ex) => {
          const choice = varietyByExercise.get(ex.exerciseId);
          const variantId = choice?.variantId ?? ex.variantId;
          const variantName = choice?.variantName ?? ex.variantName;
          return {
            templateExerciseId: ex.id,
            position: ex.position,
            exerciseId: ex.exerciseId,
            exerciseName: ex.exerciseName,
            variantId,
            variantName,
            variants: variants[ex.exerciseId] ?? [],
            defaultSets: ex.defaultSets,
            targetRepsMin: ex.targetRepsMin,
            targetRepsMax: ex.targetRepsMax,
          };
        })}
      />
    </div>
  );
}
