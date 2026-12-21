import { listPickerExercises } from "@/lib/catalog/pickerCatalog";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { NewTemplateForm } from "./NewTemplateForm";

export const dynamic = "force-dynamic";

export default async function NewTemplatePage() {
  const result = await tryDb(() =>
    withClient((client) => listPickerExercises(client, LOCAL_SEED_USER_ID)),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          New plan
        </h1>
        <p className="max-w-md text-sm text-[var(--ink-muted)]">
          Choose exercises, optional machine setups, and target sets/reps. You can pick setups when you start too.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <NewTemplateForm exercises={result.data} />
      )}
    </div>
  );
}
