import { NextResponse } from "next/server";
import { listAdminAccounts } from "@/lib/auth/accounts";
import { requireApiAdmin } from "@/lib/auth/session";
import { withClient } from "@/lib/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireApiAdmin();
  if (!auth.ok) return auth.response;
  const accounts = await withClient((client) => listAdminAccounts(client));
  return NextResponse.json({ accounts });
}
