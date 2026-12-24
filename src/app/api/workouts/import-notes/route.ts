import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { loadProjectEnv } from "@/lib/db/env";
import {
  commitSingleWorkoutNotes,
  previewSingleWorkoutNotes,
} from "@/lib/import/singleWorkoutNotes";
import { invalidateUserHistoryCache } from "@/lib/sessions/historyCache";
import { isIsoDate, todayIso } from "@/lib/workouts/paths";

loadProjectEnv();

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: {
    text?: string;
    date?: string;
    confirm?: boolean;
    replaceExisting?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = body.text ?? "";
  const date = body.date && isIsoDate(body.date) ? body.date : todayIso();

  try {
    if (!body.confirm) {
      const preview = await previewSingleWorkoutNotes(userId, text, date);
      return NextResponse.json({ preview });
    }
    const result = await commitSingleWorkoutNotes(userId, text, date, {
      replaceExisting: Boolean(body.replaceExisting),
    });
    invalidateUserHistoryCache(userId);
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not import that workout";
    const status = /already/i.test(message) ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
