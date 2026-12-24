import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withClient } from "@/lib/db/client";
import { tryDb } from "@/lib/db/queries";
import { loadWorkoutFeedback } from "@/lib/feedback/feedback";
import { formatDay } from "@/lib/format/date";
import { FeedbackForm } from "./FeedbackForm";

export const dynamic = "force-dynamic";

export default async function SessionFeedbackPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requirePageUserId();
  const { id } = await params;
  const result = await tryDb(() => withClient((client) => loadWorkoutFeedback(client, userId, id)));

  if (!result.ok) {
    return <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>;
  }
  if (!result.data) notFound();

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/session" className="text-sm text-[var(--accent)] hover:underline">
          ← Train
        </Link>
        <h1 className="page-title text-3xl">How did that go?</h1>
        <p className="page-lede text-sm">
          {result.data.title ?? "Workout"} · {formatDay(result.data.performedOn)}. Optional, and you can skip it.
        </p>
      </div>
      <FeedbackForm initial={result.data} />
    </div>
  );
}
