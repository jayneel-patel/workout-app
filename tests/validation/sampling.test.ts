import { describe, expect, it } from "vitest";
import { parseNotesFile } from "@/lib/importers/notes";
import { renderSideBySide, selectSample } from "@/lib/validation/sampling";

const day = (m: string, d: number, wd: string, w: number) =>
  [`${m} ${d} 2025`, wd, "Chest", "", "Bench Press", `${w} x 10`, `${w + 10} x 8`, ""].join("\n");
const text = Array.from({ length: 40 }, (_, i) => day("March", (i % 28) + 1, "Monday", 100 + i)).join("\n");
const file = parseNotesFile("datasheet-1.txt", text);

describe("V8 sampling", () => {
  it("is deterministic for a seed and differs across seeds", () => {
    const a = selectSample([file], { seed: 1 });
    const b = selectSample([file], { seed: 1 });
    const c = selectSample([file], { seed: 2 });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).not.toEqual(JSON.stringify(c));
  });

  it("always includes first and last sessions and at least 3 random clean sessions", () => {
    const s = selectSample([file], { seed: 5 });
    expect(s.some((x) => x.index === 0 && x.reasons.includes("first_in_file"))).toBe(true);
    expect(s.some((x) => x.index === file.sessions.length - 1 && x.reasons.includes("last_in_file"))).toBe(true);
    expect(s.filter((x) => x.reasons.includes("random_clean")).length).toBeGreaterThanOrEqual(3);
  });

  it("renders original text beside parsed values", () => {
    const md = renderSideBySide(file.sessions[0]!, ["first_in_file"]);
    expect(md).toContain("100 x 10");
    expect(md).toContain("100 × 10");
  });
});
