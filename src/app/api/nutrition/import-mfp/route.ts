import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { parseMyFitnessPalCsv } from "@/lib/nutrition/mfp";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  let body: { csv?: string };
  try {
    body = (await req.json()) as { csv?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const days = parseMyFitnessPalCsv(body.csv ?? "");
    await withTransaction(async (client) => {
      for (const day of days) {
        await client.query(
          `INSERT INTO daily_metrics (
             user_id, metric_date, calories, protein_g, carbs_g, fat_g, source
           ) VALUES ($1::uuid, $2::date, $3, $4, $5, $6, 'myfitnesspal')
           ON CONFLICT (user_id, metric_date) DO UPDATE SET
             calories = COALESCE(EXCLUDED.calories, daily_metrics.calories),
             protein_g = COALESCE(EXCLUDED.protein_g, daily_metrics.protein_g),
             carbs_g = COALESCE(EXCLUDED.carbs_g, daily_metrics.carbs_g),
             fat_g = COALESCE(EXCLUDED.fat_g, daily_metrics.fat_g),
             source = 'myfitnesspal',
             updated_at = now()`,
          [userId, day.date, day.calories == null ? null : Math.round(day.calories), day.proteinG, day.carbsG, day.fatG],
        );
      }
    });
    return NextResponse.json({ imported: days.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t import that file";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
