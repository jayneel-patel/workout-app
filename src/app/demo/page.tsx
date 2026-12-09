import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { suggestTodayTemplate } from "@/lib/sessions/suggestToday";
import { listTemplates } from "@/lib/templates/templates";

export const dynamic = "force-dynamic";

/**
 * Phase 3 observation tour — open this first, then follow the numbered links.
 * Safe to leave in the app; not wired into main nav until you want it public.
 */
export default async function DemoPage() {
  const result = await tryDb(() =>
    withClient(async (client) => {
      const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
      const suggestion = await suggestTodayTemplate(client, LOCAL_SEED_USER_ID);
      const { rows: onboard } = await client.query<{
        onboarded: boolean;
        has_loads: boolean;
      }>(
        `SELECT onboarding_completed_at IS NOT NULL AS onboarded,
                preferences ? 'startingLoads' AS has_loads
         FROM users WHERE id = $1::uuid`,
        [LOCAL_SEED_USER_ID],
      );
      const { rows: active } = await client.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM workouts
         WHERE user_id = $1::uuid AND status IN ('in_progress', 'planned')`,
        [LOCAL_SEED_USER_ID],
      );
      return {
        templateCount: templates.length,
        suggestion,
        onboarded: onboard[0]?.onboarded ?? false,
        hasLoads: onboard[0]?.has_loads ?? false,
        activeCount: Number(active[0]?.n ?? 0),
        firstTemplateId: templates[0]?.id ?? null,
        suggestedId: suggestion?.templateId ?? templates[0]?.id ?? null,
      };
    }),
  );

  const steps = [
    {
      n: 1,
      title: "Session hub + suggested today",
      href: "/session",
      body: "See in-progress / planned lists and the rotation-based suggestion.",
    },
    {
      n: 2,
      title: "Pick setups, then start",
      href: result.ok && result.data.suggestedId
        ? `/session/setup?templateId=${result.data.suggestedId}`
        : "/templates",
      body: "Confirm incline / dumbbell / MAG etc., Start now or Plan only.",
    },
    {
      n: 3,
      title: "Live runner",
      href: "/session",
      body: "After starting: lighter day, plan reps −/+, set steppers, adaptive next set, complete/skip.",
    },
    {
      n: 4,
      title: "Templates",
      href: "/templates",
      body: "History-seeded days (Chest, Triceps…). Edit or archive any template.",
    },
    {
      n: 5,
      title: "Onboarding (new-user path)",
      href: "/onboarding",
      body: "Experience / body / equipment → preview starting loads. Re-save refreshes estimates; won’t duplicate templates.",
    },
    {
      n: 6,
      title: "Analytics still works",
      href: "/analytics",
      body: "Defaults to Since 2025; All history unlocks earlier imports.",
    },
  ];

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 3 deliverable
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Demo tour
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Click through in order. Use this before you commit — tomorrow&apos;s feedback can reference these steps.
          Full notes: <span className="font-mono text-[11px]">docs/PHASE3_DEMO.md</span>
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Templates" value={String(result.data.templateCount)} />
          <Stat
            label="Suggested"
            value={result.data.suggestion?.templateName ?? "—"}
          />
          <Stat label="Open sessions" value={String(result.data.activeCount)} />
          <Stat
            label="Onboarding"
            value={result.data.onboarded ? "done" : "not yet"}
            hint={result.data.hasLoads ? "starting loads saved" : "no estimates yet"}
          />
        </section>
      )}

      <ol className="space-y-5">
        {steps.map((s) => (
          <li key={s.n} className="border-t border-[var(--line)] pt-4">
            <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">Step {s.n}</p>
            <Link
              href={s.href}
              className="mt-1 inline-block font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)] hover:text-[var(--accent)]"
            >
              {s.title} →
            </Link>
            <p className="mt-1 max-w-xl text-sm text-[var(--ink-muted)]">{s.body}</p>
          </li>
        ))}
      </ol>

      <p className="text-xs text-[var(--ink-muted)]">
        Rotations / kanban board are Phase 4 — intentionally not in this tour.
      </p>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="border-t border-[var(--line)] pt-3">
      <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{hint}</p> : null}
    </div>
  );
}
