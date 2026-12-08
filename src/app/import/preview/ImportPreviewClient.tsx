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
  const [fileName, setFileName] = useState("upload.txt");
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
      const json = (await res.json()) as { ok?: boolean; result?: { batchId: string | null }; error?: string };
      if (!res.ok) {
        setCommitMsg(json.error ?? `Commit failed (${res.status})`);
        return;
      }
      setCommitMsg(`Committed batch ${json.result?.batchId ?? "—"}. Run catalog:apply if you want gyms/variants updated.`);
    });
  }

  const preview = result?.preview;
  const dry = result?.dryRun && !("error" in result.dryRun && result.dryRun.error) ? result.dryRun : null;
  const dryError = result?.dryRun && "error" in result.dryRun ? result.dryRun.error : null;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href="/import" className="text-sm text-[var(--accent)] hover:underline">
          ← Import batches
        </Link>
        <p className="font-[family-name:var(--font-sora)] text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
          Preview
        </p>
        <h1 className="font-[family-name:var(--font-sora)] text-3xl font-semibold tracking-tight text-[var(--ink)]">
          Import notes
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[var(--ink-muted)]">
          Paste or upload a notes export, preview the parse + dry-run commit plan, then confirm. Nothing is written until
          you commit.
        </p>
      </div>

      <div className="space-y-4">
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">File name</span>
          <input
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            className="w-full rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 text-[var(--ink)] outline-none focus:border-[var(--accent)]"
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Upload .txt</span>
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-[var(--ink-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent)] file:px-3 file:py-2 file:text-sm file:font-medium file:text-white"
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Notes text</span>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResult(null);
              setCommitMsg(null);
            }}
            rows={14}
            spellCheck={false}
            className="w-full rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-3 py-2 font-mono text-xs leading-relaxed text-[var(--ink)] outline-none focus:border-[var(--accent)]"
            placeholder="Paste Apple Notes export here…"
          />
        </label>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={pending || !text.trim()}
            onClick={runPreview}
            className="inline-flex items-center rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {pending ? "Working…" : "Preview"}
          </button>
          <button
            type="button"
            disabled={pending || !preview || !!result?.error}
            onClick={runCommit}
            className="inline-flex items-center rounded-md border border-[var(--line)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] disabled:opacity-50"
          >
            Commit to database
          </button>
        </div>
      </div>

      {result?.error ? <p className="text-sm text-red-700">{result.error}</p> : null}
      {dryError ? <p className="text-sm text-red-700">Dry-run: {dryError}</p> : null}
      {commitMsg ? <p className="text-sm text-[var(--accent-deep)]">{commitMsg}</p> : null}

      {preview ? (
        <section className="space-y-6 border-t border-[var(--line)] pt-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Sessions" value={String(preview.sessions)} />
            <Stat label="Exercises" value={String(preview.exercises)} />
            <Stat label="Set rows" value={String(preview.setRows)} />
            <Stat
              label="Dates"
              value={
                preview.dateRange.first
                  ? `${preview.dateRange.first} → ${preview.dateRange.last ?? "—"}`
                  : "—"
              }
            />
          </div>
          <p className="text-sm text-[var(--ink-muted)]">
            Parser {preview.parserVersion}
            {preview.accountedOk ? " · line accounting OK" : " · line accounting mismatch"}
            {dry
              ? ` · dry-run would commit ${dry.sessionsCommitted}/${dry.sessionsTotal} (held ${dry.sessionsHeld}, excluded ${dry.sessionsExcluded})`
              : ""}
          </p>

          {preview.sampleSessions.length > 0 ? (
            <div className="space-y-2">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                First sessions
              </h2>
              <ul className="divide-y divide-[var(--line)]/70 text-sm">
                {preview.sampleSessions.map((s) => (
                  <li key={s.startLine} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="text-[var(--ink)]">
                      L{s.startLine} · {s.isoDate ?? "undated"}
                      {s.title ? ` · ${s.title}` : ""}
                    </span>
                    <span className="tabular-nums text-[var(--ink-muted)]">
                      {s.exerciseCount} ex · {s.setCount} sets
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview.issueTallies.length > 0 ? (
            <div className="space-y-2">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">
                Top issue codes
              </h2>
              <ul className="space-y-1 text-sm text-[var(--ink-muted)]">
                {preview.issueTallies.map((i) => (
                  <li key={i.code} className="flex justify-between gap-4">
                    <span className="font-mono text-xs">{i.code}</span>
                    <span className="tabular-nums">{i.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {dry?.heldReasons && dry.heldReasons.length > 0 ? (
            <div className="space-y-2">
              <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Held</h2>
              <ul className="space-y-1 text-sm text-[var(--ink-muted)]">
                {dry.heldReasons.slice(0, 15).map((h) => (
                  <li key={`${h.startLine}-${h.reason}`}>
                    L{h.startLine}: {h.reason}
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
    <div className="border-t border-[var(--line)] pt-3">
      <p className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">{value}</p>
    </div>
  );
}
