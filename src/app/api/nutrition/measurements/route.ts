import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db/client";
import { LOCAL_SEED_USER_ID } from "@/lib/db/seed";
import { saveMeasurement } from "@/lib/nutrition/measurements";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { measuredOn?: string; site?: string; value?: number; unit?: "cm" | "in"; notes?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const measurement = await withTransaction((client) =>
      saveMeasurement(client, LOCAL_SEED_USER_ID, {
        measuredOn: body.measuredOn ?? "",
        site: body.site ?? "",
        value: Number(body.value),
        unit: body.unit === "cm" ? "cm" : "in",
        notes: body.notes,
      }),
    );
    return NextResponse.json({ measurement }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Couldn’t save measurement";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
