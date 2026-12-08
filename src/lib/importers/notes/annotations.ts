import type { Grip } from "./types";

export interface ClassifiedAnnotations {
  tags: string[];
  notes: string[];
  grip: Grip | null;
}

/**
 * Maps free-text annotations ("Spotter", "Slow", "Paused", "Both", ...) to normalised tags.
 * Text that is not recognised is NEVER dropped: it is returned in `notes`.
 * A single annotation may yield several tags; the original text is always retained by the caller.
 */
export function classifyAnnotationText(texts: string[]): ClassifiedAnnotations {
  const tags = new Set<string>();
  const notes: string[] = [];
  let grip: Grip | null = null;

  for (const original of texts) {
    const t = original.trim();
    if (!t) continue;
    const lower = t.toLowerCase();
    let recognised = false;

    const add = (tag: string) => {
      tags.add(tag);
      recognised = true;
    };

    if (/\bno spotter\b/.test(lower)) add("no_spotter");
    else if (/\bspotter\b/.test(lower)) add("spotter");
    if (/\bslow|slww|slowww/.test(lower)) add("slow");
    if (/\bpaus/.test(lower)) add("paused");
    if (/\bboth\b/.test(lower)) add("both_arms");
    if (/\bsingle\b/.test(lower)) add("single_arm");
    if (/\bassist/.test(lower)) add("assisted");
    if (/\bpartial|\bhalf\b/.test(lower)) add("partial");
    if (/\bwide\b/.test(lower)) add("wide");
    if (/\bnegative\b/.test(lower)) add("negative");
    if (/\bhold\b/.test(lower)) add("hold");
    if (/\bfail/.test(lower)) add("failed");
    if (/\b(hurt|pain|injur|sharp)\b/.test(lower)) add("pain_mention");
    if (/\bkinda\b/.test(lower)) add("loose_form");
    if (/\bpartner\b/.test(lower)) add("partner_assisted");
    if (/\b(normal|hammer)\b/.test(lower) && !grip) {
      grip = /\bhammer\b/.test(lower) ? "hammer" : "normal";
      recognised = true;
    }

    // Whole-annotation matches that are a single bare letter
    if (/^n$/i.test(t) && !grip) {
      grip = "normal";
      recognised = true;
    } else if (/^h$/i.test(t) && !grip) {
      grip = "hammer";
      recognised = true;
    }

    // Always keep the verbatim text as a note unless it was *only* a pure tag word
    const pureTagOnly =
      recognised && /^(spotter|slow|paused?|both|single|assisted|partials?|wide|normal|hammer|n|h|failed)$/i.test(t);
    if (!pureTagOnly) notes.push(t);
  }

  return { tags: [...tags], notes, grip };
}
