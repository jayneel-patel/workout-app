import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { listPickerAttachments, listPickerExercises } from "@/lib/catalog/pickerCatalog";
import { withClient } from "@/lib/db/client";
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
  const userId = await requirePageUserId();
  const sp = await searchParams;
  const defaultDate = sp.date && isIsoDate(sp.date) ? sp.date : todayIso();
  const backHref =
    sp.month && isYearMonth(sp.month)
      ? `/workouts?month=${sp.month}`
      : sp.date && isIsoDate(sp.date)
        ? `/workouts?month=${sp.date.slice(0, 7)}`
        : "/workouts";
  const catalog = await tryDb(() =>
    withClient(async (client) => ({
      exercises: await listPickerExercises(client, userId),
      attachments: await listPickerAttachments(client, userId),
    })),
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
          Enter the workout yourself, or paste one day from your notes for a missed or mislogged session.
        </p>
      </div>

      {!catalog.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">{catalog.error}</p>
      ) : (
        <CreateWorkoutForm
          exercises={catalog.data.exercises}
          attachments={catalog.data.attachments}
          defaultDate={defaultDate}
        />
      )}
    </div>
  );
}
