import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { withClient } from "@/lib/db/client";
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
  const userId = await requirePageUserId();
  const sp = await searchParams;
  const result = await tryDb(() =>
    withClient((client) => listTemplates(client, userId)),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="page-title text-3xl lg:text-4xl">Plans</h1>
        <p className="page-lede text-sm lg:text-base">
          Reusable workouts you can start anytime. Build from history or make your own.
        </p>
        {sp.seeded ? (
          <p className="rounded-[var(--radius)] bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent-deep)]">
            Added {sp.seeded} starter plan{sp.seeded === "1" ? "" : "s"} from setup.
          </p>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Link href="/templates/new" className="btn-primary">
            New plan
          </Link>
          <SeedTemplatesButton />
          <Link href="/rotation" className="btn-secondary">
            Split
          </Link>
          <Link href="/session" className="btn-secondary">
            Train today
          </Link>
        </div>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load plans right now.</p>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">
          No plans yet. Use <span className="text-[var(--ink)]">Build from history</span> or create one.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {result.data.map((t) => (
            <li key={t.id} className="surface flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div className="min-w-0">
                <Link
                  href={`/templates/${t.id}`}
                  className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                >
                  {t.name}
                </Link>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {t.exerciseCount === 1 ? "1 exercise" : `${t.exerciseCount} exercises`}
                  {t.muscleGroups.length
                    ? ` · ${t.muscleGroups.map((m) => m.replace(/_/g, " ")).join(", ")}`
                    : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href={`/templates/${t.id}/edit`}
                  className="btn-secondary !min-h-[44px] px-3 text-sm md:!min-h-0 md:py-2"
                >
                  Edit
                </Link>
                <StartSessionButton templateId={t.id} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
