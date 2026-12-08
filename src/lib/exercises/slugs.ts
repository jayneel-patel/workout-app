/** Human-typed exercise paths: /analytics/exercise/bench-press */

export function exerciseSlug(canonicalName: string): string {
  return canonicalName
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[''`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function analyticsExercisePath(
  canonicalName: string,
  opts: { variantId?: string | null; asOf?: string } = {},
): string {
  const base = `/analytics/exercise/${exerciseSlug(canonicalName)}`;
  const qs = new URLSearchParams();
  if (opts.variantId) qs.set("variant", opts.variantId);
  if (opts.asOf) qs.set("asOf", opts.asOf);
  const q = qs.toString();
  return q ? `${base}?${q}` : base;
}
