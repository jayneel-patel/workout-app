"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { safeNextPath } from "@/lib/auth/nextPath";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: String(formData.get("identifier") ?? ""),
          password: String(formData.get("password") ?? ""),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; next?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t sign in");
        return;
      }
      router.push(safeNextPath(searchParams.get("next"), data.next ?? "/"));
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
        <span className="text-[var(--ink-muted)]">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="submit" disabled={pending} className="btn-primary w-full disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="text-sm text-[var(--ink-muted)]">
        <Link href="/recover" className="text-[var(--accent)] hover:underline">
          Forgot password
        </Link>
      </p>
      <p className="text-sm text-[var(--ink-muted)]">
        New here?{" "}
        <Link href="/signup" className="text-[var(--accent)] hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
