import type { Candle, Quote, RangeKey, SymbolInfo } from "../types";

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

/** Twelve Data datetimes are in the exchange timezone with no offset. We only
 * use these timestamps for ordering, not absolute display, so parsing them as
 * UTC keeps things deterministic and monotonic. */
function parseDatetime(dt: string): number {
  if (!dt) return 0;
  const iso = dt.includes(" ") ? dt.replace(" ", "T") + "Z" : dt + "T00:00:00Z";
  const ms = Date.parse(iso);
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

export function mapCandle(v: Json): Candle | null {
  const c = num(v?.close);
  if (c === null) return null;
  const o = num(v.open);
  const h = num(v.high);
  const l = num(v.low);
  return {
    t: parseDatetime(String(v.datetime)),
    o: o ?? c,
    h: h ?? c,
    l: l ?? c,
    c,
    v: num(v.volume) ?? 0,
  };
}

function mapTimeSeriesObject(obj: Json): Candle[] {
  if (!obj || obj.status === "error" || !Array.isArray(obj.values)) return [];
  const candles = obj.values
    .map(mapCandle)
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

/** Map a Perch timeframe to the best Twelve Data interval + output size. */
export function rangeToInterval(range: RangeKey): { interval: string; outputsize: number } {
  const MAP: Record<RangeKey, { interval: string; outputsize: number }> = {
    "5M": { interval: "1min", outputsize: 5 },
    "10M": { interval: "1min", outputsize: 10 },
    "30M": { interval: "1min", outputsize: 30 },
    "1H": { interval: "1min", outputsize: 60 },
    "4H": { interval: "5min", outputsize: 48 },
    "1D": { interval: "5min", outputsize: 78 },
    "1W": { interval: "30min", outputsize: 84 },
    "1M": { interval: "1day", outputsize: 22 },
    "1Y": { interval: "1day", outputsize: 252 },
    MAX: { interval: "1week", outputsize: 260 },
  };
  return MAP[range];
}
