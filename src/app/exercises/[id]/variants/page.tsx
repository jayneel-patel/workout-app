import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { resolveExerciseId, tryDb } from "@/lib/db/queries";
import { listVariantsForExercise } from "@/lib/catalog/ensureExercise";
import { analyticsExercisePath } from "@/lib/exercises/slugs";
import { AddAttachmentForm } from "./AddAttachmentForm";
import { IncrementForm } from "./IncrementForm";
import { VariantEditor } from "./VariantEditor";

export const dynamic = "force-dynamic";

export default async function ExerciseVariantsPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requirePageUserId();
  const { id: raw } = await params;
  const resolved = await tryDb(() => resolveExerciseId(userId, raw));
  if (!resolved.ok) return <p className="text-sm text-[var(--ink-muted)]">{resolved.error}</p>;
  if (!resolved.data) notFound();

  const { id, canonicalName } = resolved.data;

  const variants = await tryDb(() =>
    withClient(async (client) => {
      const list = await listVariantsForExercise(client, userId, id);
      const { rows } = await client.query<{ default_increment: string | null }>(
        `SELECT default_increment::text FROM exercises WHERE id = $1::uuid AND user_id = $2::uuid`,
        [id, userId],
      );
      return {
        list,
        increment: rows[0]?.default_increment != null ? Number(rows[0].default_increment) : null,
      };
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Link href="/exercises" className="text-sm text-[var(--accent)] hover:underline">
          ← Exercises
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {canonicalName}
        </h1>
        <p className="max-w-md text-sm text-[var(--ink-muted)]">
          Edit how you set this up (incline, dumbbell, cable, …).{" "}
          <Link href={analyticsExercisePath(canonicalName)} className="text-[var(--accent)] hover:underline">
            See progress
          </Link>
        </p>
      </div>

      {!variants.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{variants.error}</p>
      ) : (
        <>
          <IncrementForm exerciseId={id} initial={variants.data.increment} />
          <AddAttachmentForm exerciseId={id} variants={variants.data.list} />
          {variants.data.list.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">No setups yet. Add an attachment, or log this lift.</p>
          ) : (
            <VariantEditor exerciseId={id} variants={variants.data.list} />
          )}
        </>
      )}
    </div>
  );
}
