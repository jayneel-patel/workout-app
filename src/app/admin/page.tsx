import { listAdminAccounts } from "@/lib/auth/accounts";
import { requireAdminUser } from "@/lib/auth/session";
import { withClient } from "@/lib/db/client";
import { AdminAccounts } from "./AdminAccounts";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdminUser();
  const accounts = await withClient((client) => listAdminAccounts(client));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="page-title text-3xl">Accounts</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Admin can lock an account or issue a reset code. Training history stays with the person who owns it.
        </p>
      </div>
      <AdminAccounts accounts={accounts} />
    </div>
  );
}
