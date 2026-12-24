"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function SignupForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<"username" | "email">("username");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [nextPath, setNextPath] = useState("/onboarding");

  function submit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method,
          displayName: String(formData.get("displayName") ?? ""),
          username: String(formData.get("username") ?? ""),
          email: String(formData.get("email") ?? ""),
          password: String(formData.get("password") ?? ""),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        next?: string;
        recoveryCodes?: string[];
      };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t create that account");
        return;
      }
      setNextPath(data.next ?? "/onboarding");
      setRecoveryCodes(data.recoveryCodes ?? []);
    });
  }

  if (recoveryCodes) {
    return (
      <div className="surface space-y-4 p-5">
        <h2 className="font-[family-name:var(--font-sora)] text-xl font-semibold text-[var(--ink)]">
          Save these recovery codes
        </h2>
        <p className="text-sm text-[var(--ink-muted)]">
          Each code works once if you forget the password. Store them somewhere private. They will not be shown again.
        </p>
        <ul className="grid grid-cols-2 gap-2 font-mono text-sm text-[var(--ink)]">
          {recoveryCodes.map((code) => (
            <li key={code} className="rounded-[var(--radius)] border border-[var(--line)] px-3 py-2">
              {code}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => {
            router.push(nextPath);
            router.refresh();
          }}
        >
          I saved these codes
        </button>
      </div>
    );
  }

  return (
    <form action={submit} className="surface space-y-4 p-5">
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Name</span>
        <input
          name="displayName"
          autoComplete="name"
          required
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMethod("username")}
          className={`min-h-[44px] rounded-[var(--radius)] border px-3 text-sm ${
            method === "username"
              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
              : "border-[var(--line)] text-[var(--ink-muted)]"
          }`}
        >
          Username
        </button>
        <button
          type="button"
          onClick={() => setMethod("email")}
          className={`min-h-[44px] rounded-[var(--radius)] border px-3 text-sm ${
            method === "email"
              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
              : "border-[var(--line)] text-[var(--ink-muted)]"
          }`}
        >
          Email
        </button>
      </div>
      {method === "username" ? (
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Username</span>
          <input
            name="username"
            autoComplete="username"
            required
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
      ) : (
        <label className="block space-y-1.5 text-sm">
          <span className="text-[var(--ink-muted)]">Email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            required
            className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
          />
        </label>
      )}
      <label className="block space-y-1.5 text-sm">
        <span className="text-[var(--ink-muted)]">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          className="block min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg-elevated)] px-3"
        />
      </label>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      <button type="submit" disabled={pending} className="btn-primary w-full disabled:opacity-60">
        {pending ? "Creating account…" : "Create account"}
      </button>
      <p className="text-sm text-[var(--ink-muted)]">
        Already have an account?{" "}
        <Link href="/login" className="text-[var(--accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
