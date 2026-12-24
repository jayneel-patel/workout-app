import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { loadUserExercises, proposeMerges } from "@/lib/exercises/proposeMerges";
import { exerciseSlug } from "@/lib/exercises/slugs";

export const dynamic = "force-dynamic";

export default async function ExercisesPage() {
  const userId = await requirePageUserId();
  const result = await tryDb(() =>
    withClient(async (client) => {
      const exercises = await loadUserExercises(client, userId);
      const proposals = proposeMerges(exercises).filter((p) => p.confidence !== "low");
      return { exercises, proposals };
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Exercises
        </h1>
        <p className="max-w-xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Your movements and setups. Tap one to edit how you train it (incline, dumbbell, cable, …).
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      ) : (
        <>
          {result.data.proposals.length > 0 ? (
            <section className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] p-4">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                Possible duplicates
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Review these later if two names look like the same lift. Nothing merges automatically.
              </p>
              <ul className="space-y-4">
                {result.data.proposals.slice(0, 8).map((p) => (
                  <li key={p.memberIds.join("-")} className="border-t border-[var(--line)]/70 pt-3 text-sm">
                    <p className="text-[var(--ink-muted)]">{p.note}</p>
                    <ul className="mt-2 space-y-1">
                      {p.members.map((m) => (
                        <li
                          key={m.id}
                          className={m.id === p.keepId ? "font-medium text-[var(--ink)]" : "text-[var(--ink-muted)]"}
                        >
                          {m.canonicalName}{" "}
                          <span className="tabular-nums opacity-70">({m.uses})</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="space-y-1">
            <h2 className="mb-2 font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              All exercises
            </h2>
            <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)]">
              {result.data.exercises.slice(0, 50).map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/exercises/${exerciseSlug(e.canonicalName)}/variants`}
                    className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 active:bg-[var(--accent-soft)]"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[var(--ink)]">{e.canonicalName}</p>
                      {e.variants.length > 0 ? (
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                          {e.variants.slice(0, 3).join(" · ")}
                          {e.variants.length > 3 ? ` +${e.variants.length - 3}` : ""}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right text-xs tabular-nums text-[var(--ink-muted)]">
                      <p>{e.uses}</p>
                      {!e.inAnalyticsWindow ? <p className="mt-0.5">older only</p> : null}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
