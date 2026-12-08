import { describe, expect, it } from "vitest";
import { previewNotesText } from "../../src/lib/import/preview";

describe("previewNotesText", () => {
  it("summarizes a tiny notes snippet", () => {
    const text = `December 7, 2026
Sunday
Biceps, Back

Curl
20 x 10
18 x 10
`;
    const p = previewNotesText("snippet.txt", text);
    expect(p.sessions).toBe(1);
    expect(p.exercises).toBeGreaterThanOrEqual(1);
    expect(p.setRows).toBeGreaterThanOrEqual(2);
    expect(p.accountedOk).toBe(true);
    expect(p.dateRange.first).toBe("2026-12-07");
  });
});
