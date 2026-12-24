import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listPickerExercises } from "@/lib/catalog/pickerCatalog";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { getTemplate } from "@/lib/templates/templates";
import { EditTemplateForm } from "./EditTemplateForm";

export const dynamic = "force-dynamic";

export default async function EditTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requirePageUserId();
  const { id } = await params;
  const result = await tryDb(() =>
    withClient(async (client) => {
      const template = await getTemplate(client, userId, id);
      if (!template) return null;
      return {
        template,
        exercises: await listPickerExercises(client, userId),
      };
    }),
  );

  if (!result.ok) return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  if (!result.data) notFound();

  const { template, exercises } = result.data;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href={`/templates/${template.id}`} className="text-sm text-[var(--accent)] hover:underline">
          ← {template.name}
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Edit template
        </h1>
      </div>
      <EditTemplateForm
        templateId={template.id}
        initial={{
          name: template.name,
          notes: template.notes ?? "",
          exercises: template.exercises.map((ex) => ({
            exerciseId: ex.exerciseId,
            variantId: ex.variantId ?? "",
            defaultSets: ex.defaultSets != null ? String(ex.defaultSets) : "3",
            targetRepsMin: ex.targetRepsMin != null ? String(ex.targetRepsMin) : "8",
            targetRepsMax: ex.targetRepsMax != null ? String(ex.targetRepsMax) : "12",
          })),
        }}
        catalog={exercises}
      />
    </div>
  );
}
