import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { loadUserExercises, proposeMerges } from "@/lib/exercises/proposeMerges";
import { exerciseSlug } from "@/lib/exercises/slugs";

export const dynamic = "force-dynamic";

export default async function ExercisesPage() {
  const result = await tryDb(() =>
    withClient(async (client) => {
      const exercises = await loadUserExercises(client, LOCAL_SEED_USER_ID);
      const proposals = proposeMerges(exercises).filter((p) => p.confidence !== "low");
      return { exercises, proposals };
    }),
  );

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Catalog
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Exercises
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Curl techniques (hammer, preacher, bayesian…) live as variants under Curl. Leg Curl stays separate
          (hamstrings). Edit setups on each exercise’s variants page — run{" "}
          <span className="font-mono text-[11px]">npm run catalog:regroup</span> after imports.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Merge proposals ({result.data.proposals.length})
            </h2>
            {result.data.proposals.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No high/medium proposals right now.</p>
            ) : (
              <ul className="space-y-5">
                {result.data.proposals.slice(0, 40).map((p) => (
                  <li key={p.memberIds.join("-")} className="border-t border-[var(--line)] pt-4">
                    <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {p.confidence} · {p.reason}
                    </p>
                    <p className="mt-1 text-sm text-[var(--ink-muted)]">{p.note}</p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {p.members.map((m) => (
                        <li key={m.id} className={m.id === p.keepId ? "font-medium text-[var(--ink)]" : "text-[var(--ink-muted)]"}>
                          {m.id === p.keepId ? "keep · " : "merge · "}
                          {m.canonicalName}{" "}
                          <span className="tabular-nums opacity-70">({m.uses})</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 font-mono text-[11px] text-[var(--ink-muted)] break-all">
                      npm run exercises:merge -- --keep {p.keepId} --merge{" "}
                      {p.memberIds.filter((id) => id !== p.keepId).join(",")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Top exercises ({result.data.exercises.length} total)
            </h2>
            <ul className="divide-y divide-[var(--line)]/70">
              {result.data.exercises.slice(0, 50).map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="text-[var(--ink)]">
                      <Link
                        href={`/exercises/${exerciseSlug(e.canonicalName)}/variants`}
                        className="hover:text-[var(--accent)]"
                      >
                        {e.canonicalName}
                      </Link>
                    </p>
                    {e.variants.length > 0 ? (
                      <p className="mt-0.5 text-xs text-[var(--accent-deep)]">
                        {e.variants.slice(0, 4).join(" · ")}
                        {e.variants.length > 4 ? ` · +${e.variants.length - 4} setups` : ""}
                        {" · "}
                        <Link
                          href={`/exercises/${exerciseSlug(e.canonicalName)}/variants`}
                          className="text-[var(--ink-muted)] hover:text-[var(--accent)]"
                        >
                          edit
                        </Link>
                      </p>
                    ) : null}
                    {e.aliases.length > 1 ? (
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        aliases: {e.aliases.filter((a) => a !== e.canonicalName).slice(0, 4).join(" · ")}
                        {e.aliases.length > 5 ? "…" : ""}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right text-xs tabular-nums text-[var(--ink-muted)]">
                    <p>{e.uses} blocks</p>
                    {!e.inAnalyticsWindow ? (
                      <p className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                        pre-2025 only
                      </p>
                    ) : e.lastPerformedOn ? (
                      <p className="mt-0.5 opacity-80">to {e.lastPerformedOn}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
