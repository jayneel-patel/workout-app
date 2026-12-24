import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { assignWorkoutGyms } from "@/lib/catalog/gyms";
import { applyVariantsFromImports } from "@/lib/catalog/variants";
import { withTransaction } from "@/lib/db/client";
import { loadProjectEnv } from "@/lib/db/env";
import { commitNotesFile } from "@/lib/import/commitNotes";
import { invalidateUserHistoryCache } from "@/lib/sessions/historyCache";

loadProjectEnv();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  try {
    const body = (await req.json()) as { fileName?: string; text?: string; userId?: string; confirm?: boolean };
    if (!body.confirm) {
      return NextResponse.json({ error: "Pass confirm: true after reviewing the preview" }, { status: 400 });
    }
    const fileName = (body.fileName ?? "upload.txt").trim() || "upload.txt";
    const text = body.text ?? "";
    if (!text.trim()) {
      return NextResponse.json({ error: "Empty notes text" }, { status: 400 });
    }
    if (text.length > 8_000_000) {
      return NextResponse.json({ error: "File too large (8MB max)" }, { status: 400 });
    }

    const result = await commitNotesFile({
      userId,
      fileName,
      buffer: Buffer.from(text, "utf8"),
      dryRun: false,
    });

    const catalog = await withTransaction(async (client) => {
      const gyms = await assignWorkoutGyms(client, userId);
      const variants = await applyVariantsFromImports(client, userId);
      return { gyms, variants };
    });

    invalidateUserHistoryCache(userId);
    return NextResponse.json({ ok: true, result, catalog });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = /already imported/i.test(message) ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
