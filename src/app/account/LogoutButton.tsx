"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function logout() {
    setError(null);
    startTransition(async () => {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) {
        setError("Couldn’t sign out");
        return;
      }
      router.push("/login");
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <button type="button" disabled={pending} onClick={logout} className="btn-secondary disabled:opacity-60">
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
    </div>
  );
}
