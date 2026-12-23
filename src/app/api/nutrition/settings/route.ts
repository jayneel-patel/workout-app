import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { saveNutritionSettings } from "@/lib/nutrition/profile";
import type { ActivityLevel, CalorieGoal } from "@/lib/nutrition/tdee";

export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  let body: { activity?: ActivityLevel; goal?: CalorieGoal };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    await withTransaction((client) =>
      saveNutritionSettings(client, LOCAL_SEED_USER_ID, {
        activity: body.activity ?? "moderate",
        goal: body.goal ?? "maintain",
      }),
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save settings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
