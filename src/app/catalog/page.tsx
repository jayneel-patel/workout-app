import { listGyms, listTopVariants, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const result = await tryDb(async () => {
    const [gyms, variants] = await Promise.all([listGyms(), listTopVariants()]);
    return { gyms, variants };
  });

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Catalog
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Gyms & variants
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Gyms come from explicit location lines only. Variants (MAG, station #, cable setups) tag blocks so progress
          stays like-for-like — weights are never rescaled across variants. New sessions can add setups at{" "}
          <a href="/workouts/new" className="text-[var(--accent)] hover:underline">
            /workouts/new
          </a>
          .
        </p>
        <p className="font-mono text-[11px] text-[var(--ink-muted)]">
          npm run catalog:apply · npm run catalog:regroup
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Gyms ({result.data.gyms.length})
            </h2>
            {result.data.gyms.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No gyms yet — run catalog:apply after import.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {result.data.gyms.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3 text-sm">
                    <div>
                      <p className="font-medium text-[var(--ink)]">{g.name}</p>
                      {g.variants.length ? (
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{g.variants.join(" · ")}</p>
                      ) : null}
                    </div>
                    <span className="tabular-nums text-[var(--ink-muted)]">{g.workoutCount} workouts</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
              Top variants
            </h2>
            {result.data.variants.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No variants linked yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)]/70">
                {result.data.variants.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                    <div>
                      <p className="text-[var(--ink)]">
                        {v.exerciseName}{" "}
                        <span className="text-[var(--accent-deep)]">· {v.name}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {[v.weightUnit, v.comparabilityGroup].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </div>
                    <span className="tabular-nums text-[var(--ink-muted)]">{v.uses}</span>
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
