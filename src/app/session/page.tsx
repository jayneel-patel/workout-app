import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { suggestTodayTemplate } from "@/lib/sessions/suggestToday";
import { listTemplates } from "@/lib/templates/templates";
import { todayIso } from "@/lib/workouts/paths";
import { StartSessionButton } from "../templates/StartSessionButton";
import { SkipSessionButton } from "./SkipSessionButton";

export const dynamic = "force-dynamic";

export default async function SessionHubPage() {
  const today = todayIso();
  const result = await tryDb(() =>
    withClient(async (client) => {
      const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
      const suggestion = await suggestTodayTemplate(client, LOCAL_SEED_USER_ID);
      const { rows: active } = await client.query<{
        id: string;
        title_raw: string | null;
        performed_on: string;
        status: string;
      }>(
        `SELECT id::text, title_raw, performed_on::text, status::text
         FROM workouts
         WHERE user_id = $1::uuid AND status IN ('in_progress', 'planned')
         ORDER BY
           CASE status WHEN 'in_progress' THEN 0 ELSE 1 END,
           performed_on ASC,
           session_ordinal ASC
         LIMIT 20`,
        [LOCAL_SEED_USER_ID],
      );
      return { templates, active, suggestion };
    }),
  );

  const inProgress = result.ok ? result.data.active.filter((w) => w.status === "in_progress") : [];
  const planned = result.ok ? result.data.active.filter((w) => w.status === "planned") : [];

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
          Resume an open workout, run through planned days, or start a template for {today}. Suggestions lean on
          what you haven&apos;t hit recently.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          {result.data.suggestion ? (
            <section className="space-y-3 border-t border-[var(--line)] pt-6">
              <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
                Suggested today
              </h2>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-lg font-medium text-[var(--ink)]">{result.data.suggestion.templateName}</p>
                  <p className="mt-1 max-w-xl text-xs text-[var(--ink-muted)]">{result.data.suggestion.reason}</p>
                </div>
                <StartSessionButton templateId={result.data.suggestion.templateId} />
              </div>
            </section>
          ) : null}

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              In progress
            </h2>
            {inProgress.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No open sessions.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {inProgress.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <Link
                        href={`/session/${w.id}`}
                        className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                      >
                        {w.title_raw ?? "Untitled session"}
                      </Link>
                      <p className="text-xs text-[var(--ink-muted)]">{w.performed_on}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <SkipSessionButton workoutId={w.id} />
                      <Link href={`/session/${w.id}`} className="text-xs text-[var(--accent)] hover:underline">
                        Continue →
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Planned
            </h2>
            {planned.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">Nothing scheduled. Use Plan on template setup.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {planned.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <Link
                        href={`/session/${w.id}`}
                        className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                      >
                        {w.title_raw ?? "Untitled session"}
                      </Link>
                      <p className="text-xs text-[var(--ink-muted)]">{w.performed_on} · planned</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <SkipSessionButton workoutId={w.id} />
                      <Link href={`/session/${w.id}`} className="text-xs text-[var(--accent)] hover:underline">
                        Open →
                      </Link>
                    </div>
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
                <Link href="/onboarding" className="text-[var(--accent)] hover:underline">
                  Finish onboarding
                </Link>{" "}
                to seed starters, or{" "}
                <Link href="/templates/new" className="text-[var(--accent)] hover:underline">
                  create one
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
