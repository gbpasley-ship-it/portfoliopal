/**
 * Time-zone helpers for market timestamps. Candles carry true UTC instants
 * (ms); vendors that report exchange wall-clock times are converted here.
 * Pure (Intl only), tested.
 */

const partsCache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string): Intl.DateTimeFormat {
  let f = partsCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsCache.set(timeZone, f);
  }
  return f;
}

/** How far `timeZone`'s wall clock is ahead of UTC at instant `ms` (e.g. −4h for New York in summer). */
function offsetMs(ms: number, timeZone: string): number {
  const p: Record<string, number> = {};
  for (const { type, value } of fmt(timeZone).formatToParts(ms)) if (type !== "literal") p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * The UTC instant at which `timeZone`'s wall clock reads the given time —
 * e.g. 2026-10-27 09:30 in New York → 13:30Z. Correct across DST changes.
 */
export function wallClockToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const first = guess - offsetMs(guess, timeZone);
  // Re-check at the corrected instant (matters only within hours of a DST switch).
  return guess - offsetMs(first, timeZone);
}

const dateFmtCache = new Map<string, Intl.DateTimeFormat>();
/** The calendar date ("YYYY-MM-DD") in `timeZone` at instant `ms` — e.g. a bar's trading date. */
export function wallDate(ms: number, timeZone: string): string {
  let f = dateFmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    dateFmtCache.set(timeZone, f);
  }
  return f.format(ms);
}

/** Parses "YYYY-MM-DD" or "YYYY-MM-DD HH:MM[:SS]" as wall-clock time in `timeZone`. NaN if malformed. */
export function parseWallClock(text: string, timeZone: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(text.trim());
  if (!m) return NaN;
  const [, y, mo, d, h = "0", mi = "0", s = "0"] = m;
  return wallClockToUtc(timeZone, +y, +mo, +d, +h, +mi, +s);
}
