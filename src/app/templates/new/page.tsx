import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { NewTemplateForm } from "./NewTemplateForm";

export const dynamic = "force-dynamic";

export default async function NewTemplatePage() {
  const result = await tryDb(() =>
    withClient(async (client) => {
      const { rows } = await client.query<{ id: string; name: string; uses: string }>(
        `SELECT e.id::text, e.canonical_name AS name, count(we.id)::text AS uses
         FROM exercises e
         LEFT JOIN workout_exercises we ON we.exercise_id = e.id
         WHERE e.user_id = $1::uuid AND e.archived_at IS NULL
         GROUP BY e.id
         ORDER BY count(we.id) DESC, lower(e.canonical_name)
         LIMIT 80`,
        [LOCAL_SEED_USER_ID],
      );
      return rows.map((r) => ({ id: r.id, name: r.name, uses: Number(r.uses) }));
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 3
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          New template
        </h1>
        <p className="max-w-2xl text-sm text-[var(--ink-muted)]">
          Pick movements, optional setup (incline dumbbell, MAG Short, …), and target sets/reps. Leave setup blank to
          decide at session time.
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
