import { requirePageUserId } from "@/lib/auth/session";
import Link from "next/link";
import { listImportBatches, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const userId = await requirePageUserId();
  const result = await tryDb(() => listImportBatches(userId));

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="page-title text-3xl lg:text-4xl">Import notes</h1>
        <p className="page-lede text-sm lg:text-base">
          Paste or upload a workout notes file. You’ll preview what will be added before anything is saved.
        </p>
        <Link href="/import/preview" className="btn-primary">
          Add notes file
        </Link>
      </div>

      {!result.ok ? (
        <div className="surface p-5 text-sm text-[var(--ink-muted)]">
          <p className="font-medium text-[var(--ink)]">Couldn&apos;t load imports</p>
          <p className="mt-1">Try again in a moment.</p>
        </div>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">No imports yet. Start with Add notes file.</p>
      ) : (
        <ul className="surface divide-y divide-[var(--line)] overflow-hidden">
          {result.data.map((b) => (
            <li key={b.importBatchId} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3.5">
              <div>
                <p className="font-medium text-[var(--ink)]">{b.fileName}</p>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {friendlyStatus(b.status, b.validationStatus)}
                  {b.committedAt ? ` · ${new Date(b.committedAt).toLocaleDateString()}` : ""}
                </p>
              </div>
              <p className="text-sm tabular-nums text-[var(--ink-muted)]">
                {b.workoutRows} workout{b.workoutRows === 1 ? "" : "s"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function friendlyStatus(status: string, validation: string): string {
  if (status === "committed" && validation === "signed_off") return "Saved & verified";
  if (status === "committed") return "Saved";
  if (status === "rolled_back") return "Undone";
  if (status === "failed") return "Failed";
  return status.replace(/_/g, " ");
}
