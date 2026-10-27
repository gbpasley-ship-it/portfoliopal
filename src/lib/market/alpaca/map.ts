import type { Candle, RangeKey } from "../types";

/**
 * Pure mapping for Alpaca's market-data bars (https://docs.alpaca.markets/reference/stockbars).
 * Kept apart from the HTTP client so it's unit-tested without the network.
 *
 * Alpaca timestamps are true UTC (bar START time). Unlike Twelve Data, we keep
 * them as real instants, and compute exchange-local dates/times with Intl.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const DAY = 86_400_000;

/**
 * Base series we actually download — one request covers every symbol, and
 * several timeframes are cut from the same series. `lookbackMs` is how far
 * back to ask; `ttlMs` how long a download is reused.
 */
export const ALPACA_SERIES = {
  "5Min": { lookbackMs: 6 * DAY, ttlMs: 5 * 60_000, intraday: true },
  "30Min": { lookbackMs: 12 * DAY, ttlMs: 30 * 60_000, intraday: true },
  "1Day": { lookbackMs: 380 * DAY, ttlMs: 6 * 60 * 60_000, intraday: false },
  "1Week": { lookbackMs: 1900 * DAY, ttlMs: 12 * 60 * 60_000, intraday: false },
} as const;

export type AlpacaTimeframe = keyof typeof ALPACA_SERIES;

type Take = { bars: number } | { session: true } | { sinceMs: number };

/** Timeframes Alpaca serves (the rest stay with the short-range provider). */
export const ALPACA_RANGES: Partial<Record<RangeKey, { timeframe: AlpacaTimeframe; take: Take }>> = {
  "4H": { timeframe: "5Min", take: { bars: 48 } },
  // "Today" = the latest trading session, matching the day change from yesterday's close.
  "1D": { timeframe: "5Min", take: { session: true } },
  "1W": { timeframe: "30Min", take: { sinceMs: 7 * DAY } },
  "1M": { timeframe: "1Day", take: { bars: 22 } },
  "1Y": { timeframe: "1Day", take: { bars: 252 } },
  MAX: { timeframe: "1Week", take: { bars: 260 } },
};

export function isAlpacaRange(range: RangeKey): boolean {
  return range in ALPACA_RANGES;
}

const nyParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Exchange-local (New York) calendar date and minute-of-day for an instant. */
export function nyClock(ms: number): { date: string; minute: number } {
  const p: Record<string, string> = {};
  for (const { type, value } of nyParts.formatToParts(ms)) p[type] = value;
  return { date: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

const OPEN = 9 * 60 + 30;
const CLOSE = 16 * 60;

/** Regular trading hours (9:30–16:00 ET), by bar start time. */
export function isRegularSession(ms: number): boolean {
  const { minute } = nyClock(ms);
  return minute >= OPEN && minute < CLOSE;
}

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function mapBar(b: Json): Candle | null {
  const t = Date.parse(String(b?.t ?? ""));
  const c = num(b?.c);
  if (!Number.isFinite(t) || c === null) return null;
  return { t, o: num(b.o) ?? c, h: num(b.h) ?? c, l: num(b.l) ?? c, c, v: num(b.v) ?? 0 };
}

/** Appends one page of `/v2/stocks/bars` into `into` (symbol → candles). */
export function addBarsPage(into: Record<string, Candle[]>, json: Json): void {
  const bars = json?.bars;
  if (!bars || typeof bars !== "object") return;
  for (const [sym, list] of Object.entries(bars as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const key = sym.toUpperCase();
    const out = (into[key] ??= []);
    for (const b of list) {
      const k = mapBar(b);
      if (k) out.push(k);
    }
  }
}

/**
 * Finishes a download: sorts each series, keeps regular hours for intraday
 * timeframes, and fills gaps so every symbol has a bar at every timestamp any
 * of them traded (a thinly traded fund can skip 5-minute bars; carrying the
 * last price forward keeps the portfolio chart from losing those points).
 * Requested symbols with no bars come back as [] — "the vendor has nothing".
 */
export function finishSeries(
  raw: Record<string, Candle[]>,
  symbols: string[],
  intraday: boolean,
): Record<string, Candle[]> {
  const out: Record<string, Candle[]> = {};
  const times = new Set<number>();
  for (const sym of symbols) {
    let list = [...(raw[sym] ?? [])].sort((a, b) => a.t - b.t);
    if (intraday) list = list.filter((k) => isRegularSession(k.t));
    out[sym] = list;
    for (const k of list) times.add(k.t);
  }
  const timeline = [...times].sort((a, b) => a - b);
  for (const sym of symbols) {
    const list = out[sym];
    if (list.length === 0 || list.length === timeline.length) continue;
    const byT = new Map(list.map((k) => [k.t, k]));
    const filled: Candle[] = [];
    let last: Candle | null = null;
    for (const t of timeline) {
      const k = byT.get(t);
      if (k) last = k;
      else if (last) {
        // Carry forward only within the same session — never across the overnight gap's open.
        if (intraday && nyClock(last.t).date !== nyClock(t).date) continue;
        filled.push({ t, o: last.c, h: last.c, l: last.c, c: last.c, v: 0 });
        continue;
      }
      if (k) filled.push(k);
    }
    out[sym] = filled;
  }
  return out;
}

/** Cuts a timeframe out of its base series (oldest → newest). */
export function sliceAlpaca(candles: Candle[], range: RangeKey): Candle[] {
  const spec = ALPACA_RANGES[range];
  if (!spec || candles.length === 0) return candles;
  const { take } = spec;
  if ("bars" in take) return candles.slice(-take.bars);
  const lastT = candles[candles.length - 1].t;
  if ("session" in take) {
    const day = nyClock(lastT).date;
    return candles.filter((k) => nyClock(k.t).date === day);
  }
  return candles.filter((k) => k.t > lastT - take.sinceMs);
}
