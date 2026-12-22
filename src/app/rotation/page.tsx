import Link from "next/link";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { tryDb } from "@/lib/db/queries";
import { ensureActiveRotation } from "@/lib/rotations/rotations";
import { listTemplates } from "@/lib/templates/templates";
import { RotationBoard } from "./RotationBoard";

export const dynamic = "force-dynamic";

export default async function RotationPage() {
  const result = await tryDb(() =>
    withTransaction(async (client) => {
      const rotation = await ensureActiveRotation(client, LOCAL_SEED_USER_ID);
      const templates = await listTemplates(client, LOCAL_SEED_USER_ID);
      return { rotation, templates };
    }),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="page-title text-3xl lg:text-4xl">Split</h1>
        <p className="page-lede text-sm lg:text-base">
          Your usual week, and the plan to pull into today.
        </p>
      </div>

      {!result.ok ? (
        <p className="text-sm text-[var(--ink-muted)]">Couldn’t load the split. {result.error}</p>
      ) : !result.data.rotation ? (
        <p className="text-sm text-[var(--ink-muted)]">
          Add a few plans first, then come back.{" "}
          <Link href="/templates" className="text-[var(--accent)] hover:underline">
            Open plans
          </Link>
        </p>
      ) : (
        <RotationBoard
          rotation={result.data.rotation}
          templates={result.data.templates.map((template) => ({ id: template.id, name: template.name }))}
        />
      )}
    </div>
  );
}
