import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { RecoverForm } from "./RecoverForm";

export const dynamic = "force-dynamic";

export default async function RecoverPage() {
  if (await getSessionUser()) redirect("/account");
  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="space-y-2">
        <h1 className="page-title text-3xl">Reset password</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Use one unused recovery code, or a reset code from the admin. Email reset comes later, once mail can be sent.
        </p>
      </div>
      <RecoverForm />
    </div>
  );
}
