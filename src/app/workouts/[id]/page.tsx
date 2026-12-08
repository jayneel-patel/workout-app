import Link from "next/link";
import { notFound } from "next/navigation";
import { getWorkoutDetail, tryDb } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await tryDb(() => getWorkoutDetail(id));
  if (result.ok && !result.data) notFound();

  if (!result.ok) {
    return (
      <div className="space-y-4">
        <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
          ← Workouts
        </Link>
        <p className="text-sm text-[var(--ink-muted)]">{result.error}</p>
      </div>
    );
  }

  const w = result.data!;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/workouts" className="text-sm text-[var(--accent)] hover:underline">
          ← Workouts
        </Link>
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          {w.originalDateText}
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          {w.performedOn}
          {w.titleRaw ? ` · ${w.titleRaw}` : ""}
        </h1>
        {(w.gymName || (w.locationRaw && w.locationRaw.length > 0)) && (
          <p className="text-sm text-[var(--ink-muted)]">
            {w.gymName ?? "Unmapped location"}
            {w.locationRaw?.length ? ` · raw: ${w.locationRaw.join(", ")}` : ""}
          </p>
        )}
      </div>

      <div className="space-y-8">
        {w.exercises.map((ex) => (
          <section key={ex.id} className="space-y-2 border-t border-[var(--line)] pt-4">
            <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
              {ex.label}
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Catalog: {ex.exerciseName}
              {ex.variantName ? ` · ${ex.variantName}` : ""}
            </p>
            <ul className="space-y-1 font-mono text-sm text-[var(--ink-muted)]">
              {ex.sets
                .filter((s) => s.segmentIndex === 1)
                .map((s) => (
                  <li key={`${s.setNumber}-${s.segmentIndex}`}>
                    <span className="text-[var(--ink)]">{s.rawSetText}</span>
                    {s.segmentKind !== "main" ? (
                      <span className="ml-2 text-xs">({s.segmentKind})</span>
                    ) : null}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
