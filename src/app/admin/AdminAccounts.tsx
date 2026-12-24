"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type AccountRow = {
  id: string;
  displayName: string;
  role: string;
  disabled: boolean;
  identities: string;
};

export function AdminAccounts({ accounts }: { accounts: AccountRow[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState<string | null>(null);

  function run(id: string, action: "disable" | "enable" | "reset") {
    setError(null);
    setResetCode(null);
    startTransition(async () => {
      const res = await fetch(`/api/admin/accounts/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!res.ok) {
        setError(data.error ?? "Couldn’t update that account");
        return;
      }
      if (data.code) setResetCode(data.code);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}
      {resetCode ? (
        <p className="surface p-4 text-sm text-[var(--ink)]">
          Reset code, shown once: <span className="font-mono">{resetCode}</span>
        </p>
      ) : null}
      <ul className="space-y-3">
        {accounts.map((account) => (
          <li key={account.id} className="surface space-y-3 p-4">
            <div>
              <p className="font-medium text-[var(--ink)]">{account.displayName}</p>
              <p className="text-sm text-[var(--ink-muted)]">{account.identities || "No login yet"}</p>
              <p className="text-sm text-[var(--ink-muted)]">
                {account.role === "admin" ? "Admin" : "Member"}
                {account.disabled ? " · Disabled" : ""}
              </p>
            </div>
            {account.role === "admin" ? null : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  className="btn-secondary disabled:opacity-60"
                  onClick={() => run(account.id, account.disabled ? "enable" : "disable")}
                >
                  {account.disabled ? "Enable" : "Disable"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="btn-secondary disabled:opacity-60"
                  onClick={() => run(account.id, "reset")}
                >
                  Issue reset code
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
