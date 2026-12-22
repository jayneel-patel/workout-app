import Link from "next/link";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { formatDay } from "@/lib/format/date";
import { ensureActiveRotation } from "@/lib/rotations/rotations";
import { healEmptySessionsForUser } from "@/lib/sessions/startSession";
import { suggestTodayTemplate } from "@/lib/sessions/suggestToday";
import { listTemplates } from "@/lib/templates/templates";
import { isoWeekdayName } from "@/lib/workouts/paths";
import { StartSessionButton } from "../templates/StartSessionButton";
import { SkipSessionButton } from "./SkipSessionButton";

export const dynamic = "force-dynamic";

export default async function SessionHubPage() {
  const result = await tryDb(() =>
    withTransaction(async (client) => {
      // Any-day safety net: fill planned/in_progress rows that somehow have 0 exercises.
      await healEmptySessionsForUser(client, LOCAL_SEED_USER_ID);
      const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
      const suggestion = await suggestTodayTemplate(client, LOCAL_SEED_USER_ID);
      const rotation = await ensureActiveRotation(client, LOCAL_SEED_USER_ID);
      const { rows: active } = await client.query<{
        id: string;
        title_raw: string | null;
        performed_on: string;
        status: string;
        editing_from_status: string | null;
      }>(
        `SELECT id::text, title_raw, performed_on::text, status::text, editing_from_status::text
         FROM workouts
         WHERE user_id = $1::uuid AND status IN ('in_progress', 'planned')
         ORDER BY
           CASE status WHEN 'in_progress' THEN 0 ELSE 1 END,
           performed_on ASC,
           session_ordinal ASC
         LIMIT 20`,
        [LOCAL_SEED_USER_ID],
      );
      return { templates, active, suggestion, rotation };
    }),
  );

  const inProgress = result.ok ? result.data.active.filter((w) => w.status === "in_progress") : [];
  const planned = result.ok ? result.data.active.filter((w) => w.status === "planned") : [];
  const suggestion = result.ok ? result.data.suggestion : null;
  const rotation = result.ok ? result.data.rotation : null;
  const suggestionAlreadyQueued =
    !!suggestion &&
    [...inProgress, ...planned].some(
      (w) => (w.title_raw ?? "").toLowerCase() === suggestion.templateName.toLowerCase(),
    );

  return (
    <div className="space-y-8 lg:space-y-10">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Train</h1>
        <p className="page-lede text-sm lg:text-base">
          Pick up where you left off, or start a plan for today.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">
          Couldn’t load today’s workouts. {result.error}
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start lg:gap-10">
          <div className="space-y-8">
            {rotation?.week.length ? (
              <section className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
                    This week
                  </h2>
                  <Link href="/rotation" className="text-sm text-[var(--accent)] hover:underline">
                    Open split
                  </Link>
                </div>
                <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
                  {rotation.week.map((day) => (
                    <li key={day.date} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--ink)]">
                          {day.weekdayName}
                          {day.isToday ? " · Today" : ""}
                        </p>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {day.label}
                          {day.done ? " · Logged" : day.templateName && day.templateName !== day.label ? ` · ${day.templateName}` : ""}
                        </p>
                      </div>
                      {day.templateId && !day.done ? (
                        <StartSessionButton
                          templateId={day.templateId}
                          date={day.date}
                          variety
                          label={day.isToday ? "Pull into today" : "Pull"}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {suggestion && !suggestionAlreadyQueued ? (
              <section className="surface space-y-4 p-5 lg:p-6">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  {suggestion.source === "split"
                    ? "From your split"
                    : suggestion.source === "style"
                      ? "Predicted from your training"
                      : suggestion.source === "weekday"
                        ? `Usual ${suggestion.asOf ? isoWeekdayName(suggestion.asOf) : "day"}`
                        : "Suggested next"}
                </p>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-[family-name:var(--font-sora)] text-2xl font-semibold tracking-tight text-[var(--ink)]">
                      {suggestion.templateName}
                    </p>
                    <p className="mt-1.5 text-sm text-[var(--ink-muted)]">{suggestion.reason}</p>
                  </div>
                  {suggestion.templateId ? (
                    <StartSessionButton templateId={suggestion.templateId} variety={suggestion.source === "split"} />
                  ) : (
                    <div className="flex shrink-0 flex-wrap gap-2">
                      <Link href="/workouts/new" className="btn-primary">
                        Log it
                      </Link>
                      <Link href="/templates/new" className="btn-secondary">
                        Make a plan
                      </Link>
                    </div>
                  )}
                </div>
              </section>
            ) : null}

            <section className="space-y-3">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
                Drafts in progress
              </h2>
              {inProgress.length === 0 ? (
                <p className="text-sm text-[var(--ink-muted)]">Nothing open right now.</p>
              ) : (
                <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
                  {inProgress.map((w) => (
                    <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0">
                        <Link
                          href={`/session/${w.id}`}
                          className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          {w.title_raw ?? "Untitled"}
                        </Link>
                        <p className="text-xs text-[var(--ink-muted)]">{formatDay(w.performed_on)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <SkipSessionButton workoutId={w.id} editingPublished={Boolean(w.editing_from_status)} />
                        <Link href={`/session/${w.id}`} className="btn-primary !min-h-[44px] px-4 md:!min-h-0 md:py-2">
                          Continue
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {planned.length > 0 ? (
              <section className="space-y-3">
                <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
                  Scheduled drafts
                </h2>
                <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
                  {planned.map((w) => (
                    <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0">
                        <Link
                          href={`/session/${w.id}`}
                          className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          {w.title_raw ?? "Untitled"}
                        </Link>
                        <p className="text-xs text-[var(--ink-muted)]">{formatDay(w.performed_on)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <SkipSessionButton workoutId={w.id} editingPublished={Boolean(w.editing_from_status)} />
                        <Link
                          href={`/session/${w.id}`}
                          className="btn-secondary !min-h-[44px] px-4 md:!min-h-0 md:py-2"
                        >
                          Open
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
                Or pick a plan
              </h2>
              <div className="flex flex-wrap gap-3">
                <Link href="/rotation" className="text-sm text-[var(--accent)] hover:underline">
                  Split
                </Link>
                <Link href="/templates" className="text-sm text-[var(--accent)] hover:underline">
                  Manage plans
                </Link>
              </div>
            </div>
            {result.data.templates.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                No plans yet.{" "}
                <Link href="/onboarding" className="text-[var(--accent)] hover:underline">
                  Quick setup
                </Link>{" "}
                or{" "}
                <Link href="/templates/new" className="text-[var(--accent)] hover:underline">
                  create one
                </Link>
                .
              </p>
            ) : (
              <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {result.data.templates.map((t) => (
                  <li
                    key={t.id}
                    className="surface-quiet flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-[var(--ink)]">{t.name}</p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {t.exerciseCount === 1 ? "1 exercise" : `${t.exerciseCount} exercises`}
                      </p>
                    </div>
                    <StartSessionButton templateId={t.id} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
