/** Pick the setup that best matches what was logged (id, name, or label text). */
export function matchVariantId(
  variants: { id: string; name: string }[],
  opts: { variantId?: string | null; variantName?: string | null; originalLabel?: string | null },
): string | null {
  if (opts.variantId && variants.some((v) => v.id === opts.variantId)) {
    return opts.variantId;
  }

  const name = opts.variantName?.trim();
  if (name) {
    const exact = variants.find((v) => v.name.toLowerCase() === name.toLowerCase());
    if (exact) return exact.id;
  }

  const label = opts.originalLabel?.trim().toLowerCase() ?? "";
  if (!label || !variants.length) return null;

  // Longest variant name that appears in the original label wins
  // e.g. "Cable Rear Delt Fly (8W x 4H)" → "Cable · 8W x 4H" or "Cable"
  const ranked = variants
    .map((v) => ({
      id: v.id,
      score: labelIncludesVariant(label, v.name),
      len: v.name.length,
    }))
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score || b.len - a.len);

  return ranked[0]?.id ?? null;
}

function labelIncludesVariant(label: string, variantName: string): number {
  const n = variantName.toLowerCase().trim();
  if (!n) return 0;
  const compactLabel = label.replace(/[()]/g, " ").replace(/\s+/g, " ");
  const compactName = n.replace(/[·|/]/g, " ").replace(/\s+/g, " ").trim();

  // Require every meaningful token from the setup to appear in the label.
  // Longer setups score higher so "Cable · 8W x 4H" beats bare "Cable".
  const tokens = compactName.split(/\s+/).filter((t) => t.length > 1 && t !== "x");
  if (!tokens.length) return 0;
  const hit = tokens.filter((t) => compactLabel.includes(t)).length;
  if (hit !== tokens.length) return 0;
  return 100 + compactName.length + tokens.length * 10;
}
