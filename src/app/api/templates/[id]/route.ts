import { requireApiUser } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { withClient } from "@/lib/db/client";
import {
  archiveTemplate,
  getTemplate,
  updateTemplate,
  type CreateTemplateInput,
} from "@/lib/templates/templates";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  const template = await withClient((client) => getTemplate(client, userId, id));
  if (!template) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(template);
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  let body: CreateTemplateInput;
  try {
    body = (await req.json()) as CreateTemplateInput;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const template = await withClient((client) => updateTemplate(client, userId, id, body));
    return NextResponse.json(template);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    const status = /not found/i.test(message) ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireApiUser();
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  const { id } = await ctx.params;
  const ok = await withClient((client) => archiveTemplate(client, userId, id));
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
