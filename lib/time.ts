export const FRAME_COUNT = 60;
export const MAX_DAYS = 999;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY_SECONDS = 86_400;

const ISO_WITH_OFFSET =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Parses an ISO 8601 date time with an explicit offset into epoch milliseconds.
 * Returns null for anything else, including impossible dates such as February 30.
 * Fractions of a second are dropped.
 */
export function parseEnd(input: string): number | null {
  // An unencoded "+" in a query string arrives as a space. Restore it.
  const match = ISO_WITH_OFFSET.exec(input.trim().replace(/ (?=\d{2}:?\d{2}$)/, "+"));
  if (!match) return null;

  const [year, month, day, hour, minute, second] = match
    .slice(1, 7)
    .map((part) => Number(part ?? 0)) as [number, number, number, number, number, number];
  if (hour > 23 || minute > 59 || second > 59) return null;

  const local = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    local.getUTCFullYear() !== year ||
    local.getUTCMonth() !== month - 1 ||
    local.getUTCDate() !== day
  ) {
    return null;
  }

  const zone = match[7]!.toUpperCase();
  if (zone === "Z") return local.getTime();
  const offsetHours = Number(zone.slice(1, 3));
  const offsetMinutes = Number(zone.slice(-2));
  if (offsetHours > 14 || offsetMinutes > 59) return null;
  const sign = zone[0] === "-" ? -1 : 1;
  return local.getTime() - sign * (offsetHours * 60 + offsetMinutes) * MINUTE;
}

/**
 * Whole seconds left, counted from the start of the current second.
 * The result only reaches 0 once the deadline has actually passed.
 */
export function remainingSeconds(endMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((endMs - nowMs) / SECOND));
}

/** The value each frame shows, one second apart, never below 0. */
export function frameSeconds(endMs: number, nowMs: number): number[] {
  const start = remainingSeconds(endMs, nowMs);
  return Array.from({ length: FRAME_COUNT }, (_, i) => Math.max(0, start - i));
}

export type Unit = "d" | "h" | "m" | "s";
export const UNIT_SECONDS: Record<Unit, number> = { d: DAY_SECONDS, h: 3600, m: 60, s: 1 };

/**
 * Splits a duration into the given units, which must run from large to small.
 * A hidden larger unit carries over: without days, 2 days and 3 hours become 51 hours.
 */
export function splitUnits(total: number, units: readonly Unit[]): number[] {
  let rest = total;
  return units.map((unit) => {
    const value = Math.floor(rest / UNIT_SECONDS[unit]);
    rest -= value * UNIT_SECONDS[unit];
    return value;
  });
}

/** UTC offset of a time zone at a given instant, in milliseconds. */
export function zoneOffset(timeZone: string, epochMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(epochMs);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const wall = Date.UTC(
    get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"),
  );
  return wall - Math.floor(epochMs / SECOND) * SECOND;
}

export interface ZonedResult {
  iso: string;
  epochMs: number;
  /**
   * "skipped": the wall time does not exist (clocks go forward), so it moves ahead by the gap.
   * "repeated": the wall time occurs twice (clocks go back), so the first occurrence is used.
   */
  kind: "exact" | "skipped" | "repeated";
}

/** Converts a wall clock date ("2026-12-20") and time ("12:00") in a time zone to ISO 8601. */
export function zonedToIso(date: string, time: string, timeZone: string): ZonedResult | null {
  const wall = parseEnd(`${date}T${time}Z`);
  if (wall === null) return null;

  // Offsets on either side of any transition close to this wall time.
  const before = zoneOffset(timeZone, wall - DAY_SECONDS * SECOND);
  const after = zoneOffset(timeZone, wall + DAY_SECONDS * SECOND);
  const matches = [...new Set([before, after])]
    .filter((offset) => zoneOffset(timeZone, wall - offset) === offset)
    .sort((a, b) => b - a); // The larger offset is the earlier instant.

  const epochMs = wall - (matches[0] ?? before);
  const kind = matches.length === 0 ? "skipped" : matches.length === 2 ? "repeated" : "exact";
  return { iso: formatIso(epochMs, zoneOffset(timeZone, epochMs)), epochMs, kind };
}

function formatIso(epochMs: number, offsetMs: number): string {
  const local = new Date(epochMs + offsetMs).toISOString().slice(0, 19);
  const minutes = Math.round(Math.abs(offsetMs) / MINUTE);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${local}${offsetMs < 0 ? "-" : "+"}${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
