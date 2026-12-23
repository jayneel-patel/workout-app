import type pg from "pg";
import { isIsoDate } from "../workouts/paths";

export type MetricSource = "manual" | "myfitnesspal" | "apple_health";

export interface DailyMetric {
  metricDate: string;
  morningWeight: number | null;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  sleepMinutes: number | null;
  steps: number | null;
  cardioMinutes: number | null;
  notes: string | null;
  source: MetricSource;
}

function optionalNumber(value: unknown, label: string): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`${label} needs a number`);
  return n;
}

function optionalInt(value: unknown, label: string): number | null {
  const n = optionalNumber(value, label);
  if (n == null) return null;
  return Math.round(n);
}

function mapRow(row: {
  metric_date: string;
  morning_weight: string | null;
  calories: number | null;
  protein_g: string | null;
  carbs_g: string | null;
  fat_g: string | null;
  sleep_minutes: number | null;
  steps: number | null;
  cardio_minutes: number | null;
  notes: string | null;
  source: MetricSource;
}): DailyMetric {
  return {
    metricDate: row.metric_date,
    morningWeight: row.morning_weight != null ? Number(row.morning_weight) : null,
    calories: row.calories,
    proteinG: row.protein_g != null ? Number(row.protein_g) : null,
    carbsG: row.carbs_g != null ? Number(row.carbs_g) : null,
    fatG: row.fat_g != null ? Number(row.fat_g) : null,
    sleepMinutes: row.sleep_minutes,
    steps: row.steps,
    cardioMinutes: row.cardio_minutes,
    notes: row.notes,
    source: row.source,
  };
}

export async function getDailyMetric(
  client: pg.PoolClient,
  userId: string,
  metricDate: string,
): Promise<DailyMetric | null> {
  const { rows } = await client.query(
    `SELECT metric_date::text, morning_weight::text, calories, protein_g::text, carbs_g::text, fat_g::text,
            sleep_minutes, steps, cardio_minutes, notes, source::text
     FROM daily_metrics
     WHERE user_id = $1::uuid AND metric_date = $2::date`,
    [userId, metricDate],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function listDailyMetrics(
  client: pg.PoolClient,
  userId: string,
  fromDate: string,
  toDate: string,
): Promise<DailyMetric[]> {
  const { rows } = await client.query(
    `SELECT metric_date::text, morning_weight::text, calories, protein_g::text, carbs_g::text, fat_g::text,
            sleep_minutes, steps, cardio_minutes, notes, source::text
     FROM daily_metrics
     WHERE user_id = $1::uuid AND metric_date BETWEEN $2::date AND $3::date
     ORDER BY metric_date ASC`,
    [userId, fromDate, toDate],
  );
  return rows.map(mapRow);
}

export async function saveDailyMetric(
  client: pg.PoolClient,
  userId: string,
  input: {
    metricDate: string;
    morningWeight?: unknown;
    calories?: unknown;
    proteinG?: unknown;
    carbsG?: unknown;
    fatG?: unknown;
    sleepMinutes?: unknown;
    steps?: unknown;
    cardioMinutes?: unknown;
    notes?: unknown;
    source?: MetricSource;
  },
): Promise<DailyMetric> {
  if (!isIsoDate(input.metricDate)) throw new Error("Pick a date");
  const morningWeight = optionalNumber(input.morningWeight, "Weight");
  const calories = optionalInt(input.calories, "Calories");
  const proteinG = optionalNumber(input.proteinG, "Protein");
  const carbsG = optionalNumber(input.carbsG, "Carbs");
  const fatG = optionalNumber(input.fatG, "Fat");
  const sleepMinutes = optionalInt(input.sleepMinutes, "Sleep");
  const steps = optionalInt(input.steps, "Steps");
  const cardioMinutes = optionalInt(input.cardioMinutes, "Cardio minutes");
  const notes = typeof input.notes === "string" && input.notes.trim() ? input.notes.trim() : null;
  const source = input.source ?? "manual";

  await client.query(
    `INSERT INTO daily_metrics (
       user_id, metric_date, morning_weight, calories, protein_g, carbs_g, fat_g,
       sleep_minutes, steps, cardio_minutes, notes, source
     ) VALUES (
       $1::uuid, $2::date, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::metric_source
     )
     ON CONFLICT (user_id, metric_date) DO UPDATE SET
       morning_weight = EXCLUDED.morning_weight,
       calories = EXCLUDED.calories,
       protein_g = EXCLUDED.protein_g,
       carbs_g = EXCLUDED.carbs_g,
       fat_g = EXCLUDED.fat_g,
       sleep_minutes = EXCLUDED.sleep_minutes,
       steps = EXCLUDED.steps,
       cardio_minutes = EXCLUDED.cardio_minutes,
       notes = EXCLUDED.notes,
       source = EXCLUDED.source,
       updated_at = now()`,
    [
      userId,
      input.metricDate,
      morningWeight,
      calories,
      proteinG,
      carbsG,
      fatG,
      sleepMinutes,
      steps,
      cardioMinutes,
      notes,
      source,
    ],
  );

  const saved = await getDailyMetric(client, userId, input.metricDate);
  if (!saved) throw new Error("Couldn’t save that day");
  return saved;
}

/** Update only the fields the user sent. Omitted fields stay as they were. */
export async function patchDailyMetric(
  client: pg.PoolClient,
  userId: string,
  input: {
    metricDate: string;
    morningWeight?: unknown;
    calories?: unknown;
    proteinG?: unknown;
    carbsG?: unknown;
    fatG?: unknown;
    sleepMinutes?: unknown;
    steps?: unknown;
    cardioMinutes?: unknown;
    notes?: unknown;
  },
): Promise<DailyMetric> {
  const existing = await getDailyMetric(client, userId, input.metricDate);
  return saveDailyMetric(client, userId, {
    metricDate: input.metricDate,
    morningWeight: "morningWeight" in input ? input.morningWeight : existing?.morningWeight,
    calories: "calories" in input ? input.calories : existing?.calories,
    proteinG: "proteinG" in input ? input.proteinG : existing?.proteinG,
    carbsG: "carbsG" in input ? input.carbsG : existing?.carbsG,
    fatG: "fatG" in input ? input.fatG : existing?.fatG,
    sleepMinutes: "sleepMinutes" in input ? input.sleepMinutes : existing?.sleepMinutes,
    steps: "steps" in input ? input.steps : existing?.steps,
    cardioMinutes: "cardioMinutes" in input ? input.cardioMinutes : existing?.cardioMinutes,
    notes: "notes" in input ? input.notes : existing?.notes,
    source: existing?.source ?? "manual",
  });
}
