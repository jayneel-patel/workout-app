import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import {
  clearNutritionProfile,
  heightCmFromFeet,
  saveNutritionOverrides,
  saveNutritionProfile,
} from "@/lib/nutrition/setup";

export const dynamic = "force-dynamic";

function heightFromBody(body: Record<string, unknown>): number | null {
  const feet = Number(body.heightFeet);
  const inches = Number(body.heightInches);
  if (body.heightUnit === "cm") return Number(body.heightCm);
  if (Number.isFinite(feet) && Number.isFinite(inches)) return heightCmFromFeet(feet, inches);
  return null;
}

export async function PUT(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    if (body.overridesOnly) {
      const profile = await withTransaction((client) =>
        saveNutritionOverrides(client, LOCAL_SEED_USER_ID, body.overrides ?? body),
      );
      return NextResponse.json({ profile });
    }
    const profile = await withTransaction((client) =>
      saveNutritionProfile(client, LOCAL_SEED_USER_ID, { ...body, heightCm: heightFromBody(body) }),
    );
    return NextResponse.json({ profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save setup";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  await withTransaction((client) => clearNutritionProfile(client, LOCAL_SEED_USER_ID));
  return NextResponse.json({ ok: true });
}
