import Link from "next/link";
import { redirect } from "next/navigation";

/**
 * Old Phase 3 observation tour — send people to Train instead of a developer checklist.
 */
export default function DemoPage() {
  redirect("/session");
  return (
    <p className="text-sm text-[var(--ink-muted)]">
      Redirecting to{" "}
      <Link href="/session" className="text-[var(--accent)]">
        Train
      </Link>
      …
    </p>
  );
}
