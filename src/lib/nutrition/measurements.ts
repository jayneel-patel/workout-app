import type pg from "pg";
import { isIsoDate } from "../workouts/paths";

export const MEASUREMENT_SITES = ["waist", "chest", "hips", "arm", "thigh", "neck", "other"] as const;
export type MeasurementSite = (typeof MEASUREMENT_SITES)[number];

export interface MeasurementView {
  id: string;
  measuredOn: string;
  site: MeasurementSite;
  valueCm: number;
  notes: string | null;
}

export async function listMeasurements(
  client: pg.PoolClient,
  userId: string,
  limit = 20,
): Promise<MeasurementView[]> {
  const { rows } = await client.query<{
    id: string;
    measured_on: string;
    site: MeasurementSite;
    value_cm: string;
    notes: string | null;
  }>(
    `SELECT id::text, measured_on::text, site::text, value_cm::text, notes
     FROM body_measurements
     WHERE user_id = $1::uuid
     ORDER BY measured_on DESC, created_at DESC
     LIMIT $2`,
    [userId, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    measuredOn: row.measured_on,
    site: row.site,
    valueCm: Number(row.value_cm),
    notes: row.notes,
  }));
}

export async function saveMeasurement(
  client: pg.PoolClient,
  userId: string,
  input: { measuredOn: string; site: string; value: number; unit: "cm" | "in"; notes?: string | null },
): Promise<MeasurementView> {
  if (!isIsoDate(input.measuredOn)) throw new Error("Pick a date");
  if (!MEASUREMENT_SITES.includes(input.site as MeasurementSite)) throw new Error("Pick a measurement");
  if (!(input.value > 0)) throw new Error("Enter a measurement above zero");
  const valueCm = Math.round((input.unit === "in" ? input.value * 2.54 : input.value) * 10) / 10;
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO body_measurements (user_id, measured_on, site, value_cm, notes)
     VALUES ($1::uuid, $2::date, $3::measurement_site, $4, $5)
     RETURNING id::text`,
    [userId, input.measuredOn, input.site, valueCm, input.notes?.trim() || null],
  );
  return {
    id: rows[0]!.id,
    measuredOn: input.measuredOn,
    site: input.site as MeasurementSite,
    valueCm,
    notes: input.notes?.trim() || null,
  };
}
