import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { listTemplates } from "@/lib/templates/templates";
import { SeedTemplatesButton } from "./SeedTemplatesButton";
import { StartSessionButton } from "./StartSessionButton";

export const dynamic = "force-dynamic";

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ seeded?: string }>;
}) {
  const sp = await searchParams;
  const result = await tryDb(() =>
    withClient((client) => listTemplates(client, LOCAL_SEED_USER_ID)),
  );

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 3
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Templates
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Your profile keeps muscle-group titles (Chest, Triceps). Other profiles default to Push / Pull / Legs —
          inferred from what was trained even when imports never said those words. Seed from your recent history or
          build manually.
        </p>
        {sp.seeded ? (
          <p className="text-sm text-[var(--accent)]">
            Onboarding created {sp.seeded} starter template{sp.seeded === "1" ? "" : "s"}.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            href="/templates/new"
            className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[var(--accent-deep)]"
          >
            New template
          </Link>
          <SeedTemplatesButton />
          <Link
            href="/session"
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)]"
          >
            Today&apos;s session
          </Link>
        </div>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">
          No templates yet. Use <span className="text-[var(--ink)]">Seed from history</span> or create one manually.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--line)]/70">
          {result.data.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <Link
                  href={`/templates/${t.id}`}
                  className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                >
                  {t.name}
                </Link>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {t.exerciseCount} exercise{t.exerciseCount === 1 ? "" : "s"}
                  {t.muscleGroups.length
                    ? ` · ${t.muscleGroups.map((m) => m.replace(/_/g, " ")).join(", ")}`
                    : ""}
                </p>
              </div>
              <StartSessionButton templateId={t.id} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
