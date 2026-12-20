import { NextResponse } from "next/server";
import { loadProjectEnv } from "@/lib/db/env";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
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
      const preview = await previewSingleWorkoutNotes(LOCAL_SEED_USER_ID, text, date);
      return NextResponse.json({ preview });
    }
    const result = await commitSingleWorkoutNotes(LOCAL_SEED_USER_ID, text, date, {
      replaceExisting: Boolean(body.replaceExisting),
    });
    invalidateUserHistoryCache(LOCAL_SEED_USER_ID);
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not import that workout";
    const status = /already/i.test(message) ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
