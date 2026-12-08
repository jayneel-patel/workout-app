import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isTitleLine, parseDateLine, parseNotesFile, parseWeekdayLine } from "../../src/lib/importers/notes";

describe("date and header parsing", () => {
  it("parses assorted date formats", () => {
    expect(parseDateLine("November 2 2026")).toMatchObject({ month: 11, day: 2, year: 2026 });
    expect(parseDateLine("January 2nd, 2025")).toMatchObject({ month: 1, day: 2, year: 2025 });
    expect(parseDateLine("May 13")).toMatchObject({ month: 5, day: 13, year: null });
    expect(parseDateLine("Sept 3 2026")).toMatchObject({ month: 9, day: 3 });
  });
  it("detects multiple dates on one line", () => {
    const d = parseDateLine("August 7, August 8");
    expect(d).toMatchObject({ month: 8, day: 7 });
    expect(d?.extras).toEqual([{ month: 8, day: 8, year: null }]);
  });
  it("does not mistake the file header for a date", () => {
    expect(parseDateLine("May 2022 Data - July 2023 (exact year and day of week missing)")).toBeNull();
    expect(parseDateLine("June 5 2026 to September 2 2026")).toBeNull();
  });
  it("weekday lines", () => {
    expect(parseWeekdayLine("Monday ")).toMatchObject({ weekday: "Monday", trailing: null });
    expect(parseWeekdayLine("Friday Drexel")).toMatchObject({ trailing: "Drexel" });
    expect(parseWeekdayLine("Monday Night Football")).not.toBeNull();
    expect(parseWeekdayLine("Bench Press")).toBeNull();
  });
  it("title detection", () => {
    for (const t of ["Biceps, Back", "Chest + Arms", "Shoulders and Back", "Chest (triceps tomorrow)", "Chest and Triceps V2", "Back + Basketball"]) {
      expect(isTitleLine(t), t).toBe(true);
    }
    for (const t of ["Plate Back Extension", "Lat Pulldown", "Back Extension", "Incline Treadmill"]) {
      expect(isTitleLine(t), t).toBe(false);
    }
  });
});

const NOV_2 = `November Gym

November 2 2026
Monday
Biceps, Back

EZ Preacher Curl
35 x 14
45 x 6
47.5 x 2 / 35 x 10
35 x 10
35 x 8 / 25 x 10

Incline Dumbbell Curl
50 x 8
`;

describe("session parsing (spec example, November 2 2026)", () => {
  const file = parseNotesFile("example.txt", NOV_2);
  it("finds one session with date/weekday/title", () => {
    expect(file.sessions).toHaveLength(1);
    const s = file.sessions[0]!;
    expect(s.isoDate).toBe("2026-11-02");
    expect(s.yearInferred).toBe(false);
    expect(s.weekdayRaw).toBe("Monday");
    expect(s.titleRaw).toBe("Biceps, Back");
    expect(s.exercises.map((e) => e.rawName)).toEqual(["EZ Preacher Curl", "Incline Dumbbell Curl"]);
  });
  it("parses the drop set as specified", () => {
    const curl = file.sessions[0]!.exercises[0]!;
    expect(curl.sets).toHaveLength(5);
    const drop = curl.sets[2]!;
    expect(drop.setType).toBe("drop");
    expect(drop.segments.map((g) => [g.weight, g.reps, g.kind])).toEqual([
      [47.5, 2, "main"],
      [35, 10, "drop"],
    ]);
    expect(curl.sets[4]!.setType).toBe("drop");
  });
  it("accounts for every non-blank line", () => {
    const a = file.lineAccounting;
    const total = a.header + a.date + a.weekday + a.location + a.title + a.exerciseName + a.set + a.cardio + a.qualifier + a.unparsed;
    expect(total).toBe(a.nonBlankLines);
  });
});

describe("year inference and layouts", () => {
  const yearless = `Gym #1
May 2022 Data - July 2023

May 13
Chest and Arms
Bench Press
135 x 12

December 30
Back
Lat Pulldown
100 x 10

January 2
Chest
Bench Press
135 x 10
`;
  it("rolls the year over at December -> January and marks the year as inferred", () => {
    const f = parseNotesFile("y.txt", yearless);
    expect(f.sessions.map((s) => s.isoDate)).toEqual(["2022-05-13", "2022-12-30", "2023-01-02"]);
    expect(f.sessions.every((s) => s.yearInferred)).toBe(true);
  });

  it("supports a weekday written before the date", () => {
    const f = parseNotesFile(
      "w.txt",
      `Sheet
May 2024 to Dec 2024

Wednesday
May 15
Chest, Arms
Bench Press
135 x 15

Thursday
May 16
Back
Lat Pulldown
90 x 30
`,
    );
    expect(f.sessions.map((s) => [s.isoDate, s.weekdayRaw])).toEqual([
      ["2024-05-15", "Wednesday"],
      ["2024-05-16", "Thursday"],
    ]);
  });

  it("flags a weekday that does not match the date and offers (but never applies) candidates", () => {
    const f = parseNotesFile(
      "m.txt",
      `Gym

May 12 2026
Tuesday
Chest
Bench Press
135 x 10

April 30 2026
Thursday
Shoulders
Smith Shoulder Press
45 x 10

May 15 2026
Friday
Chest
Bench Press
135 x 10
`,
    );
    const s = f.sessions[1]!;
    expect(s.isoDate).toBe("2026-04-30"); // untouched
    const codes = s.issues.map((i) => i.code);
    expect(codes).toContain("out_of_chronological_order");
    expect(s.issues.find((i) => i.code === "out_of_chronological_order")!.message).toContain("2026-05-14");
  });

  it("treats cardio blocks as cardio records, not sets", () => {
    const f = parseNotesFile(
      "c.txt",
      `Gym

December 2 2026
Wednesday
Cardio

Incline Treadmill
10 incline
4 speed
120 min
8 miles total

Tricep Dips
Body x 10
`,
    );
    const ex = f.sessions[0]!.exercises;
    expect(ex[0]!.isCardio).toBe(true);
    expect(ex[0]!.sets).toHaveLength(0);
    expect(ex[0]!.cardio).toHaveLength(1);
    expect(ex[0]!.cardio[0]).toMatchObject({ inclinePercent: 10, speedMph: 4, durationMinutes: 120, distanceMiles: 8 });
    expect(ex[1]!.sets[0]!.segments[0]).toMatchObject({ weightKind: "bodyweight", reps: 10 });
  });

  it("keeps ladder protocol lines as exercise names, not unparsed sets", () => {
    const f = parseNotesFile(
      "l.txt",
      `Gym

January 6th, 2025
Monday
Back, Biceps

10-9-8 bicep curl
50lbs / 2:54
`,
    );
    const ex = f.sessions[0]!.exercises[0]!;
    expect(ex.rawName).toBe("10-9-8 bicep curl");
    expect(ex.sets).toHaveLength(1);
  });
});

// Integration check against the user's real notes. Skipped automatically if the (git-ignored) folder is absent.
const sampleDir = path.resolve(__dirname, "../../data-samples");
const haveSamples = fs.existsSync(sampleDir) && fs.readdirSync(sampleDir).some((f) => /^datasheet-\d+\.txt$/.test(f));

describe.skipIf(!haveSamples)("real notes: structural integrity", () => {
  const files = haveSamples
    ? fs.readdirSync(sampleDir).filter((f) => /^datasheet-\d+\.txt$/.test(f)).sort()
    : [];
  for (const f of files) {
    it(`${f}: every non-blank line is accounted for and every session has a date`, () => {
      const text = fs.readFileSync(path.join(sampleDir, f), "utf8");
      const parsed = parseNotesFile(f, text);
      const a = parsed.lineAccounting;
      const total = a.header + a.date + a.weekday + a.location + a.title + a.exerciseName + a.set + a.cardio + a.qualifier + a.unparsed;
      expect(total).toBe(a.nonBlankLines);
      expect(parsed.sessions.length).toBeGreaterThan(0);
      for (const s of parsed.sessions) {
        expect(s.year, `${f}:${s.startLine}`).not.toBeNull();
        expect(s.rawText.length).toBeGreaterThan(0);
      }
    });
    it(`${f}: no set values were fabricated (every weight/rep appears in the raw line)`, () => {
      const text = fs.readFileSync(path.join(sampleDir, f), "utf8");
      const parsed = parseNotesFile(f, text);
      for (const s of parsed.sessions)
        for (const ex of s.exercises)
          for (const set of ex.sets)
            for (const seg of set.segments) {
              // every numeric value must be traceable to the raw text (annotations included).
              // Exception: plate-stack totals ("6 + 25 x 10" → 295) are derived as N×45+M.
              const plateStack = set.issues.some((i) => i.code === "plate_stack_45");
              for (const v of [plateStack ? null : seg.weight, seg.reps]) {
                if (v === null) continue;
                const re = new RegExp(`(^|[^0-9.])${String(v).replace(".", "\\.")}([^0-9]|$)`);
                expect(re.test(set.raw), `${f}:${set.sourceLine} "${set.raw}" value ${v}`).toBe(true);
              }
            }
    });
  }
});
