import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { SignupForm } from "./SignupForm";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <div className="mx-auto max-w-md space-y-6">
      <div className="space-y-2">
        <h1 className="page-title text-3xl">Create an account</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Choose a password here. The owner username or email then keeps the workout history already saved. Any other signup starts empty.
        </p>
      </div>
      <SignupForm />
    </div>
  );
}
