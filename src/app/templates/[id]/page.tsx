import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { getTemplate } from "@/lib/templates/templates";
import { ArchiveButton } from "./ArchiveButton";
import { StartSessionButton } from "../StartSessionButton";

export const dynamic = "force-dynamic";

export default async function TemplateDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await requirePageUserId();
  const { id } = await params;
  const result = await tryDb(() =>
    withClient((client) => getTemplate(client, userId, id)),
  );

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  const t = result.data;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/templates" className="text-sm text-[var(--accent)] hover:underline">
          ← Plans
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
              {t.name}
            </h1>
            {t.notes ? <p className="mt-2 text-sm text-[var(--ink-muted)]">{t.notes}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/templates/${t.id}/edit`}
              className="btn-secondary !min-h-[44px] px-4 text-sm md:!min-h-0 md:py-2"
            >
              Edit plan
            </Link>
            <ArchiveButton templateId={t.id} />
            <StartSessionButton templateId={t.id} />
          </div>
        </div>
      </div>

      <ol className="divide-y divide-[var(--line)]/70">
        {t.exercises.map((ex) => (
          <li key={ex.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm">
            <div>
              <span className="tabular-nums text-[var(--ink-muted)]">{ex.position}. </span>
              <span className="text-[var(--ink)]">{ex.exerciseName}</span>
              {ex.variantName ? (
                <span className="text-[var(--ink-muted)]"> · {ex.variantName}</span>
              ) : null}
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              {ex.defaultSets != null ? `${ex.defaultSets} sets` : "sets open"}
              {ex.targetRepsMin != null || ex.targetRepsMax != null
                ? ` · ${ex.targetRepsMin ?? "?"}-${ex.targetRepsMax ?? "?"} reps`
                : ""}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
