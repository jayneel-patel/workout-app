import { parseNotesFile, PARSER_VERSION, type ParsedFile } from "../importers/notes";

export interface ImportPreviewSummary {
  parserVersion: string;
  fileName: string;
  sessions: number;
  exercises: number;
  setRows: number;
  cardioBouts: number;
  dateRange: { first: string | null; last: string | null };
  lineAccounting: ParsedFile["lineAccounting"];
  accountedOk: boolean;
  issueTallies: { code: string; count: number }[];
  sampleSessions: {
    startLine: number;
    isoDate: string | null;
    title: string | null;
    exerciseCount: number;
    setCount: number;
  }[];
}

export function previewNotesText(fileName: string, text: string): ImportPreviewSummary {
  const parsed = parseNotesFile(fileName, text);
  const a = parsed.lineAccounting;
  const accounted =
    a.header + a.date + a.weekday + a.location + a.title + a.exerciseName + a.set + a.cardio + a.qualifier + a.unparsed;

  const issueMap = new Map<string, number>();
  let exercises = 0;
  let setRows = 0;
  let cardioBouts = 0;
  const dates: string[] = [];

  for (const s of parsed.sessions) {
    if (s.isoDate) dates.push(s.isoDate);
    for (const i of s.issues) issueMap.set(i.code, (issueMap.get(i.code) ?? 0) + 1);
    for (const ex of s.exercises) {
      exercises += 1;
      setRows += ex.sets.length;
      cardioBouts += ex.cardio.length;
      for (const i of ex.issues) issueMap.set(i.code, (issueMap.get(i.code) ?? 0) + 1);
      for (const set of ex.sets) {
        for (const i of set.issues) issueMap.set(i.code, (issueMap.get(i.code) ?? 0) + 1);
      }
    }
  }

  return {
    parserVersion: PARSER_VERSION,
    fileName,
    sessions: parsed.sessions.length,
    exercises,
    setRows,
    cardioBouts,
    dateRange: { first: dates[0] ?? null, last: dates.at(-1) ?? null },
    lineAccounting: a,
    accountedOk: accounted === a.nonBlankLines,
    issueTallies: [...issueMap.entries()]
      .map(([code, count]) => ({ code, count }))
      .sort((x, y) => y.count - x.count)
      .slice(0, 20),
    sampleSessions: parsed.sessions.slice(0, 12).map((s) => ({
      startLine: s.startLine,
      isoDate: s.isoDate,
      title: s.titleRaw,
      exerciseCount: s.exercises.length,
      setCount: s.exercises.reduce((n, e) => n + e.sets.length, 0),
    })),
  };
}
