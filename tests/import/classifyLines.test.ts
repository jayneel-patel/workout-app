import { describe, expect, it } from "vitest";
import { parseNotesFile } from "../../src/lib/importers/notes";
import { splitPhysicalLines } from "../../src/lib/validation/census";
import { classifyPhysicalLines } from "../../src/lib/import/classifyLines";

const SAMPLE = `My Log 2025

Monday
January 6, 2025
Chest
Bench Press
135 x 8
135 x 6 / 115 x 8
Incline Treadmill
10 incline 3.0 speed 10 mins
`;

describe("classifyPhysicalLines", () => {
  it("covers every physical line and tags known classes", () => {
    const parsed = parseNotesFile("sample.txt", SAMPLE);
    const { lines } = splitPhysicalLines(SAMPLE);
    const classified = classifyPhysicalLines(parsed, lines);

    expect(classified).toHaveLength(lines.length);
    expect(classified.every((c) => c.lineNo >= 1)).toBe(true);

    const byNo = new Map(classified.map((c) => [c.lineNo, c]));
    expect(byNo.get(1)?.lineClass).toBe("file_header");
    expect([...byNo.values()].some((c) => c.lineClass === "date")).toBe(true);
    expect([...byNo.values()].some((c) => c.lineClass === "weekday")).toBe(true);
    expect([...byNo.values()].some((c) => c.lineClass === "title")).toBe(true);
    expect([...byNo.values()].filter((c) => c.lineClass === "set").length).toBeGreaterThanOrEqual(2);
    expect([...byNo.values()].some((c) => c.lineClass === "exercise_name")).toBe(true);
  });
});
