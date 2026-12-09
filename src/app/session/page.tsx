import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { listTemplates } from "@/lib/templates/templates";
import { todayIso } from "@/lib/workouts/paths";
import { StartSessionButton } from "../templates/StartSessionButton";

export const dynamic = "force-dynamic";

export default async function SessionHubPage() {
  const today = todayIso();
  const result = await tryDb(() =>
    withClient(async (client) => {
      const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
      const { rows: active } = await client.query<{
        id: string;
        title_raw: string | null;
        performed_on: string;
        status: string;
      }>(
        `SELECT id::text, title_raw, performed_on::text, status::text
         FROM workouts
         WHERE user_id = $1::uuid AND status IN ('in_progress', 'planned')
         ORDER BY performed_on DESC, session_ordinal DESC
         LIMIT 5`,
        [LOCAL_SEED_USER_ID],
      );
      return { templates, active };
    }),
  );

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 3
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Session
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Resume an in-progress workout or start a template for {today}. First-set suggestions pull from your
          recent like-for-like history (default 2025+).
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Active
            </h2>
            {result.data.active.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No open sessions.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {result.data.active.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <Link href={`/session/${w.id}`} className="font-medium text-[var(--ink)] hover:text-[var(--accent)]">
                        {w.title_raw ?? "Untitled session"}
                      </Link>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {w.performed_on} · {w.status.replace(/_/g, " ")}
                      </p>
                    </div>
                    <Link href={`/session/${w.id}`} className="text-xs text-[var(--accent)] hover:underline">
                      Continue →
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
                Start from template
              </h2>
              <Link href="/templates/new" className="text-sm text-[var(--accent)] hover:underline">
                New template
              </Link>
            </div>
            {result.data.templates.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                No templates yet.{" "}
                <Link href="/templates/new" className="text-[var(--accent)] hover:underline">
                  Create one
                </Link>
                .
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {result.data.templates.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-medium text-[var(--ink)]">{t.name}</p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {t.exerciseCount} exercise{t.exerciseCount === 1 ? "" : "s"}
                      </p>
                    </div>
                    <StartSessionButton templateId={t.id} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
