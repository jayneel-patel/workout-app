import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { listGyms, listTopVariants, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const userId = await requirePageUserId();
  const result = await tryDb(async () => {
    const [gyms, variants] = await Promise.all([listGyms(userId), listTopVariants(userId)]);
    return { gyms, variants };
  });

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Gyms & setups
        </h1>
        <p className="max-w-md text-sm leading-relaxed text-[var(--ink-muted)]">
          Places you train and machine/cable setups used so progress stays comparable.
        </p>
        <Link href="/workouts/new" className="text-sm font-medium text-[var(--accent)] hover:underline">
          Log a workout →
        </Link>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load this right now.</p>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              Gyms ({result.data.gyms.length})
            </h2>
            {result.data.gyms.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">
                No gyms yet — they show up after you import notes with location lines.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)]">
                {result.data.gyms.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3.5 text-sm">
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

          <section className="space-y-3">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              Common setups
            </h2>
            {result.data.variants.length === 0 ? (
              <p className="text-sm text-[var(--ink-muted)]">No setups linked yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)]">
                {result.data.variants.map((v) => (
                  <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm">
                    <div>
                      <p className="text-[var(--ink)]">
                        {v.exerciseName}{" "}
                        <span className="text-[var(--ink-muted)]">· {v.name}</span>
                      </p>
                    </div>
                    <span className="tabular-nums text-[var(--ink-muted)]">{v.uses} uses</span>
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
