import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { listVariantsForExercise } from "@/lib/catalog/ensureExercise";
import { getTemplate } from "@/lib/templates/templates";
import { SessionSetupForm } from "./SessionSetupForm";

export const dynamic = "force-dynamic";

export default async function SessionSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ templateId?: string }>;
}) {
  const { templateId } = await searchParams;
  if (!templateId) notFound();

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
      return { template, variants };
    }),
  );

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  const { template, variants } = result.data;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/templates" className="text-sm text-[var(--accent)] hover:underline">
          ← Templates
        </Link>
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 3
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Start · {template.name}
        </h1>
        <p className="max-w-2xl text-sm text-[var(--ink-muted)]">
          Confirm setups for today (incline dumbbell, MAG Short, …). Leave as template default or pick Any.
        </p>
      </div>

      <SessionSetupForm
        templateId={template.id}
        exercises={template.exercises.map((ex) => ({
          templateExerciseId: ex.id,
          position: ex.position,
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName,
          variantId: ex.variantId,
          variantName: ex.variantName,
          variants: variants[ex.exerciseId] ?? [],
        }))}
      />
    </div>
  );
}
