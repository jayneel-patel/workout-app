import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { createMeal, type MealItemInput } from "@/lib/nutrition/meals";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: {
    mealDate?: string;
    mealName?: string | null;
    calories?: number | null;
    proteinG?: number | null;
    carbsG?: number | null;
    fatG?: number | null;
    items?: MealItemInput[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const meal = await withTransaction((client) =>
      createMeal(client, userId, {
        mealDate: body.mealDate ?? "",
        mealName: body.mealName,
        calories: body.calories ?? null,
        proteinG: body.proteinG ?? null,
        carbsG: body.carbsG ?? null,
        fatG: body.fatG ?? null,
        items: body.items,
      }),
    );
    return NextResponse.json({ meal }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save meal";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
