import Link from "next/link";
import { listIdentities } from "@/lib/auth/accounts";
import { requirePageUser } from "@/lib/auth/session";
import { withClient } from "@/lib/db/client";
import { AddIdentityForm, PasswordForm, RecoveryCodesForm } from "./AccountForms";
import { LogoutButton } from "./LogoutButton";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requirePageUser();
  const identities = await withClient((client) => listIdentities(client, user.id));
  const username = identities.find((item) => item.kind === "username")?.value ?? null;
  const email = identities.find((item) => item.kind === "email")?.value ?? null;

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="space-y-2">
        <h1 className="page-title text-3xl">Account</h1>
        <p className="text-sm text-[var(--ink-muted)]">This login keeps your training history separate from other people.</p>
      </div>
      <div className="surface space-y-3 p-5">
        <p className="text-sm text-[var(--ink-muted)]">Name</p>
        <p className="text-[var(--ink)]">{user.displayName}</p>
        <p className="text-sm text-[var(--ink-muted)]">Username</p>
        <p className="text-[var(--ink)]">{username ?? "Not added yet"}</p>
        <p className="text-sm text-[var(--ink-muted)]">Email</p>
        <p className="text-[var(--ink)]">{email ?? "Not added yet"}</p>
        {user.role === "admin" ? (
          <Link href="/admin" className="inline-block text-sm text-[var(--accent)] hover:underline">
            Admin accounts
          </Link>
        ) : null}
        <Link href="/onboarding" className="inline-block text-sm text-[var(--accent)] hover:underline">
          Profile setup
        </Link>
      </div>
      {!username ? (
        <div className="surface p-5">
          <AddIdentityForm kind="username" />
        </div>
      ) : null}
      {!email ? (
        <div className="surface p-5">
          <AddIdentityForm kind="email" />
        </div>
      ) : null}
      <div className="surface space-y-3 p-5">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Password</h2>
        <PasswordForm />
      </div>
      <div className="surface space-y-3 p-5">
        <h2 className="font-[family-name:var(--font-sora)] text-lg font-semibold text-[var(--ink)]">Recovery codes</h2>
        <p className="text-sm text-[var(--ink-muted)]">New codes replace the unused ones from before.</p>
        <RecoveryCodesForm />
      </div>
      <LogoutButton />
    </div>
  );
}
