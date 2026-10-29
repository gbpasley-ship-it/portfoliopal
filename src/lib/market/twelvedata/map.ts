import type { Candle, Quote, RangeKey, SymbolInfo } from "../types";
import { parseWallClock, wallDate } from "../tz";

/**
 * Pure mapping between Twelve Data JSON and our domain types. Kept separate from
 * the HTTP client so it can be unit-tested against real captured payloads
 * (see map.test.ts). Twelve Data returns all numbers as strings and orders
 * time_series newest-first.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export function isTwelveError(json: Json): boolean {
  return Boolean(json) && json.status === "error";
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** US listings' exchange time zone — Twelve Data's default when `meta` doesn't say. */
const DEFAULT_TZ = "America/New_York";

/**
 * Twelve Data datetimes are exchange wall-clock times with no offset
 * ("2026-10-27 09:30:00" = 9:30 in New York). Convert to the true UTC
 * instant, like every other provider, so charts can show the real time.
 */
function parseDatetime(dt: string, timeZone: string): number {
  const ms = dt ? parseWallClock(dt, timeZone) : NaN;
  return Number.isFinite(ms) ? ms : 0;
}

export function mapQuote(raw: Json, fallbackSymbol: string): Quote | null {
  if (!raw || raw.status === "error") return null;
  const price = num(raw.close);
  if (price === null) return null;
  const previousClose = num(raw.previous_close);
  const change = num(raw.change) ?? (previousClose !== null ? price - previousClose : 0);
  const pct = num(raw.percent_change);
  const timeSec = num(raw.timestamp) ?? num(raw.last_quote_at);
  return {
    symbol: String(raw.symbol ?? fallbackSymbol).toUpperCase(),
    name: typeof raw.name === "string" ? raw.name : undefined,
    price,
    previousClose: previousClose ?? price,
    dayChange: change,
    dayChangePct: pct !== null ? pct / 100 : previousClose ? change / previousClose : 0,
    currency: typeof raw.currency === "string" ? raw.currency : "USD",
    time: timeSec !== null ? timeSec * 1000 : Date.now(),
  };
}

export function parseQuotesResponse(json: Json, symbols: string[]): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  if (!json || json.status === "error") return out;
  // Single-symbol responses are not keyed by symbol.
  if (json.symbol && json.close !== undefined) {
    const q = mapQuote(json, String(json.symbol));
    if (q) out[q.symbol] = q;
    return out;
  }
  for (const sym of symbols) {
    const key = sym.toUpperCase();
    const raw = json[key] ?? json[sym];
    const q = mapQuote(raw, key);
    if (q) out[key] = q;
  }
  return out;
}

export function mapCandle(v: Json, timeZone: string = DEFAULT_TZ): Candle | null {
  const c = num(v?.close);
  if (c === null) return null;
  const o = num(v.open);
  const h = num(v.high);
  const l = num(v.low);
  return {
    t: parseDatetime(String(v.datetime), timeZone),
    o: o ?? c,
    h: h ?? c,
    l: l ?? c,
    c,
    v: num(v.volume) ?? 0,
  };
}

function mapTimeSeriesObject(obj: Json): Candle[] {
  if (!obj || obj.status === "error" || !Array.isArray(obj.values)) return [];
  const tz = typeof obj.meta?.exchange_timezone === "string" ? obj.meta.exchange_timezone : DEFAULT_TZ;
  const candles = obj.values
    .map((v: Json) => mapCandle(v, tz))
    .filter((c: Candle | null): c is Candle => c !== null);
  candles.sort((a: Candle, b: Candle) => a.t - b.t); // oldest -> newest for charting
  return candles;
}

export function parseTimeSeriesResponse(
  json: Json,
  symbols: string[],
): Record<string, Candle[]> {
  const out: Record<string, Candle[]> = {};
  if (!json) return out;
  // Single-symbol responses carry `meta`/`values` at the top level.
  if (Array.isArray(json.values) || json.meta) {
    const sym = String(json.meta?.symbol ?? symbols[0] ?? "").toUpperCase();
    if (sym) out[sym] = mapTimeSeriesObject(json);
    return out;
  }
  for (const sym of symbols) {
    const key = sym.toUpperCase();
    out[key] = mapTimeSeriesObject(json[key] ?? json[sym]);
  }
  return out;
}

export function parseSearchResponse(json: Json): SymbolInfo[] {
  if (!json || !Array.isArray(json.data)) return [];
  const seen = new Set<string>();
  const results: SymbolInfo[] = [];
  for (const d of json.data) {
    const symbol = String(d.symbol ?? "").toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    results.push({
      symbol,
      name: String(d.instrument_name ?? symbol),
      exchange: typeof d.exchange === "string" ? d.exchange : undefined,
      sector: typeof d.instrument_type === "string" ? d.instrument_type : undefined,
    });
    if (results.length >= 12) break;
  }
  return results;
}

/**
 * Base series we actually download. Several Perch timeframes share one series
 * (e.g. 5M–1H are all slices of the last 60 one-minute bars), so flipping
 * between timeframes costs no extra credits. `ttlMs` is how long a downloaded
 * base series is reused — short for intraday, long for daily/weekly bars that
 * only change once a session.
 */
export const BASE_SERIES = {
  "1min": { outputsize: 60, ttlMs: 2 * 60_000 },
  "5min": { outputsize: 78, ttlMs: 5 * 60_000 },
  "30min": { outputsize: 84, ttlMs: 30 * 60_000 },
  "1day": { outputsize: 252, ttlMs: 6 * 60 * 60_000 },
  "1week": { outputsize: 260, ttlMs: 12 * 60 * 60_000 },
} as const;

export type BaseInterval = keyof typeof BASE_SERIES;

/** Which base series a timeframe is cut from, and how much of it to keep. */
const RANGE_SPEC: Record<RangeKey, { interval: BaseInterval; take: number | "session" }> = {
  "5M": { interval: "1min", take: 5 },
  "10M": { interval: "1min", take: 10 },
  "30M": { interval: "1min", take: 30 },
  "1H": { interval: "1min", take: 60 },
  "4H": { interval: "5min", take: 48 },
  // "Today" = the latest trading session only, so the chart matches the
  // day change measured from yesterday's close.
  "1D": { interval: "5min", take: "session" },
  "1W": { interval: "30min", take: 84 },
  "1M": { interval: "1day", take: 22 },
  "1Y": { interval: "1day", take: 252 },
  MAX: { interval: "1week", take: 260 },
};

export function rangeToInterval(range: RangeKey): { interval: BaseInterval; outputsize: number } {
  const { interval } = RANGE_SPEC[range];
  return { interval, outputsize: BASE_SERIES[interval].outputsize };
}

/**
 * Cuts a timeframe out of its base series (oldest → newest). "Session" means
 * the bars whose New York calendar date matches the newest bar's.
 */
export function sliceForRange(candles: Candle[], range: RangeKey): Candle[] {
  if (candles.length === 0) return candles;
  const { take } = RANGE_SPEC[range];
  if (take === "session") {
    const day = (t: number) => wallDate(t, DEFAULT_TZ);
    const last = day(candles[candles.length - 1].t);
    return candles.filter((c) => day(c.t) === last);
  }
  return candles.slice(-take);
}
