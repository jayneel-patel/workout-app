import Link from "next/link";
import { withClient } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { isYearMonth } from "@/lib/workouts/calendar";
import { isIsoDate, todayIso } from "@/lib/workouts/paths";
import { CreateWorkoutForm } from "./CreateWorkoutForm";

export const dynamic = "force-dynamic";

export default async function NewWorkoutPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; month?: string }>;
}) {
  const sp = await searchParams;
  const defaultDate = sp.date && isIsoDate(sp.date) ? sp.date : todayIso();
  const backHref =
    sp.month && isYearMonth(sp.month)
      ? `/workouts?month=${sp.month}`
      : sp.date && isIsoDate(sp.date)
        ? `/workouts?month=${sp.date.slice(0, 7)}`
        : "/workouts";
  const catalog = await tryDb(() =>
    withClient(async (client) => {
      const { rows } = await client.query<{
        id: string;
        canonical_name: string;
        uses: string;
      }>(
        `SELECT e.id::text, e.canonical_name, count(we.id)::text AS uses
         FROM exercises e
         LEFT JOIN workout_exercises we ON we.exercise_id = e.id
         WHERE e.user_id = $1::uuid AND e.archived_at IS NULL
         GROUP BY e.id, e.canonical_name
         ORDER BY count(we.id) DESC, e.canonical_name
         LIMIT 80`,
        [LOCAL_SEED_USER_ID],
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.canonical_name,
        uses: Number(r.uses),
      }));
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href={backHref} className="text-sm text-[var(--accent)] hover:underline">
          ← History
        </Link>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          New workout
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Pick a movement, then an existing setup — or describe a new one (implement / angle / attachment). New
          setups are saved as variants for next time.
        </p>
      </div>

      {!catalog.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{catalog.error}</p>
      ) : (
        <CreateWorkoutForm exercises={catalog.data} defaultDate={defaultDate} />
      )}
    </div>
  );
}
