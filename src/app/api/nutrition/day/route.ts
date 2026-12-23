import { NextResponse } from "next/server";
import { withClient, withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { getDailyMetric, saveDailyMetric } from "@/lib/nutrition/metrics";
import { isIsoDate, todayIso } from "@/lib/workouts/paths";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const date = new URL(req.url).searchParams.get("date") ?? todayIso();
  if (!isIsoDate(date)) return NextResponse.json({ error: "Pick a date" }, { status: 400 });
  const day = await withClient((client) => getDailyMetric(client, LOCAL_SEED_USER_ID, date));
  return NextResponse.json({ day });
}

export async function PUT(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const day = await withTransaction((client) =>
      saveDailyMetric(client, LOCAL_SEED_USER_ID, {
        metricDate: String(body.metricDate ?? ""),
        morningWeight: body.morningWeight,
        calories: body.calories,
        proteinG: body.proteinG,
        carbsG: body.carbsG,
        fatG: body.fatG,
        sleepMinutes: body.sleepMinutes,
        steps: body.steps,
        cardioMinutes: body.cardioMinutes,
        notes: body.notes,
      }),
    );
    return NextResponse.json({ day });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save that day";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
