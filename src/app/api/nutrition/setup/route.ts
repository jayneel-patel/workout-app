import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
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
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    if (body.overridesOnly) {
      const profile = await withTransaction((client) =>
        saveNutritionOverrides(client, userId, body.overrides ?? body),
      );
      return NextResponse.json({ profile });
    }
    const profile = await withTransaction((client) =>
      saveNutritionProfile(client, userId, { ...body, heightCm: heightFromBody(body) }),
    );
    return NextResponse.json({ profile });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save setup";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE() {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  await withTransaction((client) => clearNutritionProfile(client, userId));
  return NextResponse.json({ ok: true });
}
