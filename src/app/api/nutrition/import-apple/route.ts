import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { parseAppleHealthXml } from "@/lib/nutrition/appleHealth";
import { addDaysIso, todayIso } from "@/lib/workouts/paths";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an Apple Health export.xml file" }, { status: 400 });
    }
    const xml = await file.text();
    const days = parseAppleHealthXml(xml, addDaysIso(todayIso(), -120));
    const { rows } = await withTransaction(async (client) => {
      const user = await client.query<{ preferred_weight_unit: "lb" | "kg" }>(
        `SELECT preferred_weight_unit::text FROM users WHERE id = $1::uuid`,
        [userId],
      );
      const unit = user.rows[0]?.preferred_weight_unit ?? "lb";
      for (const day of days) {
        let weight = day.morningWeight;
        if (weight != null && day.weightUnit && day.weightUnit !== unit) {
          weight = unit === "kg" ? Math.round(weight * 0.45359237 * 10) / 10 : Math.round((weight / 0.45359237) * 10) / 10;
        }
        await client.query(
          `INSERT INTO daily_metrics (
             user_id, metric_date, morning_weight, calories, steps, sleep_minutes, source
           ) VALUES ($1::uuid, $2::date, $3, $4, $5, $6, 'apple_health')
           ON CONFLICT (user_id, metric_date) DO UPDATE SET
             morning_weight = COALESCE(daily_metrics.morning_weight, EXCLUDED.morning_weight),
             calories = COALESCE(daily_metrics.calories, EXCLUDED.calories),
             steps = COALESCE(EXCLUDED.steps, daily_metrics.steps),
             sleep_minutes = COALESCE(EXCLUDED.sleep_minutes, daily_metrics.sleep_minutes),
             source = CASE
               WHEN daily_metrics.calories IS NULL AND daily_metrics.morning_weight IS NULL THEN 'apple_health'
               ELSE daily_metrics.source
             END,
             updated_at = now()`,
          [userId, day.date, weight, day.calories, day.steps, day.sleepMinutes],
        );
      }
      return { rows: days.length };
    });
    return NextResponse.json({ imported: rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t import that file";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
