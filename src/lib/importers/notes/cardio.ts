import type { CardioRecord } from "./types";

const CARDIO_NAME = /(treadmill|elliptical|stair\s?master|stairmaster|stair climber|bike|cycling|rowing machine|jog|\brun(ning)?\b|\bwalk(ing)?\b)/i;

export function isCardioName(name: string): boolean {
  return /^cardio$/i.test(name.trim()) || CARDIO_NAME.test(name);
}

/** A cardio data line has a number labelled with incline / speed / miles / mph. */
export function isCardioDataLine(text: string): boolean {
  return (
    /\d+(?:\.\d+)?\s*(incline|speed|mph|miles?)\b/i.test(text) ||
    (/\d/.test(text) && /\btreadmill\b/i.test(text))
  );
}

export interface CardioFields {
  inclinePercent: number | null;
  speedMph: number | null;
  durationMinutes: number | null;
  distanceMiles: number | null;
}

export function parseCardioFields(text: string): CardioFields {
  const fields: CardioFields = {
    inclinePercent: null,
    speedMph: null,
    durationMinutes: null,
    distanceMiles: null,
  };
  let minutes: number | null = null;
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s*(incline|speed|mph|miles?|mins?|minutes?|hours?|hrs?)\b/gi)) {
    const value = Number(m[1]);
    const label = m[2]!.toLowerCase();
    if (label === "incline") fields.inclinePercent ??= value;
    else if (label === "speed" || label === "mph") fields.speedMph ??= value;
    else if (label.startsWith("mile")) fields.distanceMiles ??= value;
    else if (label.startsWith("h")) minutes = (minutes ?? 0) + value * 60;
    else minutes = (minutes ?? 0) + value;
  }
  fields.durationMinutes = minutes;
  return fields;
}

export function newCardioRecord(): CardioRecord {
  return {
    inclinePercent: null,
    speedMph: null,
    durationMinutes: null,
    distanceMiles: null,
    isTotal: false,
    rawLines: [],
    sourceLines: [],
  };
}

/**
 * Adds a cardio line to the current record if there is no conflict; otherwise starts a new record
 * (e.g. two interval lines "4 speed x 8 incline 18.5min" / "3 speed x 15 incline 5min").
 */
export function mergeCardioLine(
  records: CardioRecord[],
  text: string,
  sourceLine: number,
): CardioRecord[] {
  const fields = parseCardioFields(text);
  let current = records.at(-1);
  const isTotal = /^total\b/i.test(text.trim());
  const conflicts =
    current &&
    (Object.keys(fields) as (keyof CardioFields)[]).some(
      (k) => fields[k] !== null && current![k] !== null,
    );
  if (!current || conflicts || isTotal || current.isTotal) {
    current = newCardioRecord();
    current.isTotal = isTotal;
    records.push(current);
  }
  for (const k of Object.keys(fields) as (keyof CardioFields)[]) {
    if (fields[k] !== null && current[k] === null) current[k] = fields[k];
  }
  current.rawLines.push(text);
  current.sourceLines.push(sourceLine);
  return records;
}
