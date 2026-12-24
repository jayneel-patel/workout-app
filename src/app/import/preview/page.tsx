import { requirePageUserId } from "@/lib/auth/session";
import { ImportPreviewClient } from "./ImportPreviewClient";

export const dynamic = "force-dynamic";

export default async function ImportPreviewPage() {
  await requirePageUserId();
  return <ImportPreviewClient />;
}
