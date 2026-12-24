import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import { updateVariant, type VariantSpec } from "@/lib/catalog/variants";

/** PATCH — edit a variant's name / setup attributes for future sessions. */
export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string; variantId: string }> },
) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id: exerciseId, variantId } = await ctx.params;
  let body: Partial<VariantSpec> & { name?: string };
  try {
    body = (await req.json()) as Partial<VariantSpec> & { name?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const updated = await withClient(async (client) => {
      const { rows } = await client.query<{ ok: boolean }>(
        `SELECT true AS ok FROM exercise_variants
         WHERE id = $1::uuid AND exercise_id = $2::uuid AND user_id = $3::uuid`,
        [variantId, exerciseId, userId],
      );
      if (!rows[0]) throw new Error("Variant not found on this exercise");
      return updateVariant(client, userId, variantId, body);
    });
    return NextResponse.json(updated);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Update failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
