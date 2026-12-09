import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { resolveExerciseId, tryDb } from "@/lib/db/queries";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { listVariantsForExercise } from "@/lib/catalog/ensureExercise";
import { analyticsExercisePath, exerciseSlug } from "@/lib/exercises/slugs";
import { VariantEditor } from "./VariantEditor";

export const dynamic = "force-dynamic";

export default async function ExerciseVariantsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const resolved = await tryDb(() => resolveExerciseId(LOCAL_SEED_USER_ID, raw));
  if (!resolved.ok) return <p className="text-sm text-[var(--ink-muted)]">{resolved.error}</p>;
  if (!resolved.data) notFound();

  const { id, canonicalName } = resolved.data;
  const slug = exerciseSlug(canonicalName);

  const variants = await tryDb(() =>
    withClient((client) => listVariantsForExercise(client, LOCAL_SEED_USER_ID, id)),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/exercises" className="text-sm text-[var(--accent)] hover:underline">
          ← Exercises
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {canonicalName}
          <span className="font-normal text-[var(--ink-muted)]"> · variants</span>
        </h1>
        <p className="max-w-2xl text-sm text-[var(--ink-muted)]">
          Edit setup labels and attributes. Changes apply to filtering/graphs going forward; historical sets stay linked
          to this variant id.{" "}
          <Link href={analyticsExercisePath(canonicalName)} className="text-[var(--accent)] hover:underline">
            Open analytics
          </Link>
        </p>
      </div>

      {!variants.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{variants.error}</p>
      ) : variants.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">No variants yet — create one from a workout or regroup.</p>
      ) : (
        <VariantEditor exerciseId={id} exerciseSlug={slug} variants={variants.data} />
      )}
    </div>
  );
}
