import { describe, expect, it } from "vitest";
import {
  buildMonthCells,
  defaultSelectedDay,
  nextMonthStartIso,
  parseYearMonth,
  shiftYearMonth,
} from "../../src/lib/workouts/calendar";

describe("history calendar helpers", () => {
  it("parses a month or falls back to today", () => {
    expect(parseYearMonth("2026-12", "2026-01-04")).toBe("2026-12");
    expect(parseYearMonth("2026-13", "2026-01-04")).toBe("2026-01");
    expect(parseYearMonth(undefined, "2026-12-20")).toBe("2026-12");
  });

  it("builds a Sunday-start December 2026 grid", () => {
    const cells = buildMonthCells("2026-12");
    expect(cells[0]).toEqual({ iso: null, day: null }); // Dec 1 2026 is Tuesday
    expect(cells[2]).toEqual({ iso: "2026-12-01", day: 1 });
    expect(cells.at(-1)?.iso === "2026-12-31" || cells.at(-1)?.iso === null).toBe(true);
    expect(cells.filter((c) => c.iso).length).toBe(31);
    expect(cells.length % 7).toBe(0);
  });

  it("shifts months across year boundaries", () => {
    expect(shiftYearMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftYearMonth("2026-12", 1)).toBe("2027-01");
    expect(nextMonthStartIso("2026-12")).toBe("2027-01-01");
  });

  it("selects today in the current month, otherwise the latest workout day", () => {
    expect(defaultSelectedDay("2026-12", "2026-12-20", ["2026-12-04"])).toBe("2026-12-20");
    expect(defaultSelectedDay("2026-11", "2026-12-20", ["2026-11-02", "2026-11-18"])).toBe("2026-11-18");
  });
});
