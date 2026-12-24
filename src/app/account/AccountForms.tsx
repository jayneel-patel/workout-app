"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function AddIdentityForm({ kind }: { kind: "username" | "email" }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = kind === "email" ? "Email" : "Username";

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/auth/identity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, value: String(formData.get("value") ?? "") }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t save that login");
        return;
      }
      router.refresh();
    });
  }

  return (
    <form action={submit} className="space-y-2">
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Add {label.toLowerCase()}</span>
        <input
          name="value"
          type={kind === "email" ? "email" : "text"}
          required
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="submit" disabled={pending} className="btn-secondary disabled:opacity-60">
        {pending ? "Saving…" : `Save ${label.toLowerCase()}`}
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function submit(formData: FormData) {
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: String(formData.get("currentPassword") ?? ""),
          newPassword: String(formData.get("newPassword") ?? ""),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t change the password");
        return;
      }
      setSaved(true);
    });
  }

  return (
    <form action={submit} className="space-y-3">
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Current password</span>
        <input
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">New password</span>
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {saved ? <p className="text-sm text-[var(--ink-muted)]">Password updated.</p> : null}
      <button type="submit" disabled={pending} className="btn-secondary disabled:opacity-60">
        {pending ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}

export function RecoveryCodesForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/auth/recovery-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: String(formData.get("password") ?? "") }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; recoveryCodes?: string[] };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t make new recovery codes");
        return;
      }
      setCodes(data.recoveryCodes ?? []);
    });
  }

  return (
    <div className="space-y-3">
      <form action={submit} className="space-y-3">
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Password to make new recovery codes</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
        {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
        <button type="submit" disabled={pending} className="btn-secondary disabled:opacity-60">
          {pending ? "Saving…" : "Make new codes"}
        </button>
      </form>
      {codes ? (
        <ul className="grid grid-cols-2 gap-2 font-mono text-sm text-[var(--ink)]">
          {codes.map((code) => (
            <li key={code} className="rounded-[var(--radius)] border border-[var(--line)] px-3 py-2">
              {code}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
