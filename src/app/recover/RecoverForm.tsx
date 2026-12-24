"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function RecoverForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/auth/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: String(formData.get("identifier") ?? ""),
          code: String(formData.get("code") ?? ""),
          newPassword: String(formData.get("newPassword") ?? ""),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; next?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t reset that password");
        return;
      }
      router.push(data.next ?? "/");
      router.refresh();
    });
  }

  return (
    <form action={submit} className="surface space-y-4 p-5">
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Username or email</span>
        <input
          name="identifier"
          autoComplete="username"
          required
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Recovery code</span>
        <input
          name="code"
          autoComplete="one-time-code"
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
      <button type="submit" disabled={pending} className="btn-primary w-full disabled:opacity-60">
        {pending ? "Saving…" : "Set new password"}
      </button>
      <p className="text-sm text-[var(--ink-muted)]">
        Remembered it?{" "}
        <Link href="/login" className="text-[var(--accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
