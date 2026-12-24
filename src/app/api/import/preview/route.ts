import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { commitNotesFile } from "@/lib/import/commitNotes";
import { previewNotesText } from "@/lib/import/preview";
import { loadProjectEnv } from "@/lib/db/env";

loadProjectEnv();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  try {
    const body = (await req.json()) as { fileName?: string; text?: string; userId?: string };
    const fileName = (body.fileName ?? "upload.txt").trim() || "upload.txt";
    const text = body.text ?? "";
    if (!text.trim()) {
      return NextResponse.json({ error: "Empty notes text" }, { status: 400 });
    }
    if (text.length > 8_000_000) {
      return NextResponse.json({ error: "File too large (8MB max for preview)" }, { status: 400 });
    }

    const preview = previewNotesText(fileName, text);
    const buffer = Buffer.from(text, "utf8");
    let dryRun;
    try {
      dryRun = await commitNotesFile({ userId, fileName, buffer, dryRun: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      dryRun = { error: message };
    }

    return NextResponse.json({ preview, dryRun });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
