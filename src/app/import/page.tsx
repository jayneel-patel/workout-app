import Link from "next/link";
import { listImportBatches, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const result = await tryDb(() => listImportBatches());

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Phase 1
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Import history
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Committed notes batches for your profile. Raw lines stay forever; observed workouts can be rolled back per
          batch. Preview a new file below before committing.
        </p>
        <Link
          href="/import/preview"
          className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white shadow-[var(--shadow)] transition hover:bg-[var(--accent-deep)]"
        >
          Preview / import notes
        </Link>
      </div>

      {!result.ok ? (
        <div className="rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] p-5 text-sm text-[var(--ink-muted)]">
          <p className="font-medium text-[var(--ink)]">Could not load batches</p>
          <p className="mt-2 text-xs opacity-80">{result.error}</p>
          <Link href="/" className="mt-3 inline-block text-[var(--accent)] hover:underline">
            Back home
          </Link>
        </div>
      ) : result.data.length === 0 ? (
        <p className="text-sm text-[var(--ink-muted)]">
          No batches yet. Run <code className="text-[var(--accent-deep)]">npm run db:commit-notes</code>.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                <th className="py-3 pr-4 font-medium">File</th>
                <th className="py-3 pr-4 font-medium">Status</th>
                <th className="py-3 pr-4 font-medium">Validation</th>
                <th className="py-3 pr-4 font-medium">Workouts</th>
                <th className="py-3 pr-4 font-medium">Raw lines</th>
                <th className="py-3 font-medium">Committed</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map((b) => (
                <tr key={b.importBatchId} className="border-b border-[var(--line)]/70">
                  <td className="py-3 pr-4 font-medium text-[var(--ink)]">{b.fileName}</td>
                  <td className="py-3 pr-4 text-[var(--ink-muted)]">{b.status}</td>
                  <td className="py-3 pr-4 text-[var(--ink-muted)]">{b.validationStatus}</td>
                  <td className="py-3 pr-4 tabular-nums text-[var(--ink)]">{b.workoutRows}</td>
                  <td className="py-3 pr-4 tabular-nums text-[var(--ink-muted)]">{b.rawLineRows}</td>
                  <td className="py-3 text-[var(--ink-muted)]">
                    {b.committedAt ? new Date(b.committedAt).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
