"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

type PreviewResponse = {
  preview?: {
    parserVersion: string;
    fileName: string;
    sessions: number;
    exercises: number;
    setRows: number;
    cardioBouts: number;
    dateRange: { first: string | null; last: string | null };
    accountedOk: boolean;
    issueTallies: { code: string; count: number }[];
    sampleSessions: {
      startLine: number;
      isoDate: string | null;
      title: string | null;
      exerciseCount: number;
      setCount: number;
    }[];
  };
  dryRun?: {
    error?: string;
    sessionsTotal?: number;
    sessionsCommitted?: number;
    sessionsHeld?: number;
    sessionsExcluded?: number;
    heldReasons?: { startLine: number; reason: string }[];
    excludedReasons?: { startLine: number; reason: string }[];
  };
  error?: string;
};

export function ImportPreviewClient() {
  const [fileName, setFileName] = useState("My notes");
  const [text, setText] = useState("");
  const [result, setResult] = useState<PreviewResponse | null>(null);
  const [commitMsg, setCommitMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onFile(file: File | null) {
    if (!file) return;
    setFileName(file.name);
    void file.text().then((t) => {
      setText(t);
      setResult(null);
      setCommitMsg(null);
    });
  }

  function runPreview() {
    setCommitMsg(null);
    startTransition(async () => {
      const res = await fetch("/api/import/preview", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileName, text }),
      });
      const json = (await res.json()) as PreviewResponse;
      setResult(json);
    });
  }

  function runCommit() {
    setCommitMsg(null);
    startTransition(async () => {
      const res = await fetch("/api/import/commit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileName, text, confirm: true }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setCommitMsg(json.error ?? "Couldn’t save this file. Try preview again.");
        return;
      }
      setCommitMsg("Saved. Your workouts are in History.");
    });
  }

  const preview = result?.preview;
  const dry = result?.dryRun && !("error" in result.dryRun && result.dryRun.error) ? result.dryRun : null;
  const dryError = result?.dryRun && "error" in result.dryRun ? result.dryRun.error : null;
  const canSave = !!preview && !result?.error && !dryError;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/import" className="text-sm text-[var(--accent)] hover:underline">
          ← Imports
        </Link>
        <h1 className="page-title text-3xl lg:text-4xl">Add notes</h1>
        <p className="page-lede text-sm lg:text-base">
          1) Upload or paste · 2) Preview · 3) Save if it looks right. Nothing is stored until you tap Save.
        </p>
      </div>

      <div className="surface space-y-4 p-4 sm:p-5">
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Name for this file</span>
          <input
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            className="w-full min-h-[44px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--control)] px-3 py-2 text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Upload a text file</span>
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-[var(--ink-muted)] file:mr-3 file:min-h-[44px] file:rounded-xl file:border-0 file:bg-[var(--accent)] file:px-4 file:text-sm file:font-medium file:text-[var(--on-accent)]"
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Or paste notes</span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResult(null);
              setCommitMsg(null);
            }}
            rows={12}
            spellCheck={false}
            className="w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--control)] px-3 py-3 text-sm leading-relaxed text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            placeholder="Paste your workout notes here…"
          />
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button
            type="button"
            disabled={pending || !text.trim()}
            onClick={runPreview}
            className="btn-primary disabled:opacity-50 sm:min-w-[8rem]"
          >
            {pending ? "Working…" : "Preview"}
          </button>
          <button
            type="button"
            disabled={pending || !canSave}
            onClick={runCommit}
            className="btn-secondary disabled:opacity-50 sm:min-w-[8rem]"
          >
            Save to my log
          </button>
        </div>
      </div>

      {result?.error ? <p className="text-sm text-[var(--danger)]">{result.error}</p> : null}
      {dryError ? <p className="text-sm text-[var(--danger)]">{dryError}</p> : null}
      {commitMsg ? (
        <p className="rounded-xl bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent-deep)]">
          {commitMsg}{" "}
          {commitMsg.startsWith("Saved") ? (
            <Link href="/workouts" className="font-medium underline">
              Open history
            </Link>
          ) : null}
        </p>
      ) : null}

      {preview ? (
        <section className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Workouts found" value={String(preview.sessions)} />
            <Stat label="Exercises" value={String(preview.exercises)} />
            <Stat label="Sets" value={String(preview.setRows)} />
            <Stat
              label="Date range"
              value={
                preview.dateRange.first
                  ? `${preview.dateRange.first.slice(0, 7)}…`
                  : "—"
              }
            />
          </div>
          {dry ? (
            <p className="text-sm text-[var(--ink-muted)]">
              Ready to save about {dry.sessionsCommitted} of {dry.sessionsTotal} workouts
              {(dry.sessionsHeld ?? 0) > 0 ? ` · ${dry.sessionsHeld} need a closer look` : ""}
              {(dry.sessionsExcluded ?? 0) > 0 ? ` · ${dry.sessionsExcluded} skipped as duplicates` : ""}.
            </p>
          ) : null}

          {preview.sampleSessions.length > 0 ? (
            <div className="space-y-2">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                Sample workouts
              </h2>
              <ul className="divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-elevated)] text-sm">
                {preview.sampleSessions.map((s) => (
                  <li key={s.startLine} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                    <span className="text-[var(--ink)]">
                      {s.isoDate ?? "No date"}
                      {s.title ? ` · ${s.title}` : ""}
                    </span>
                    <span className="tabular-nums text-[var(--ink-muted)]">
                      {s.exerciseCount} moves · {s.setCount} sets
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {dry?.heldReasons && dry.heldReasons.length > 0 ? (
            <div className="space-y-2">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                Needs attention
              </h2>
              <ul className="space-y-2 text-sm text-[var(--ink-muted)]">
                {dry.heldReasons.slice(0, 8).map((h) => (
                  <li key={`${h.startLine}-${h.reason}`} className="rounded-lg bg-[var(--bg-elevated)] px-3 py-2">
                    {h.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-quiet px-3 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-sora)] text-lg font-semibold tracking-tight text-[var(--ink)]">
        {value}
      </p>
    </div>
  );
}
