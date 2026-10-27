import type { Candle, RangeKey } from "./market/types";

/**
 * Browser chart cache. Chart candles come from a free tier that delivers 8
 * symbols a minute, shared by every visitor — so each browser keeps the last
 * complete chart it drew and shows it instantly next time (labeled with its
 * age) while fresh data loads. Pure: the localStorage plumbing lives in
 * `portfolio/storage.ts`, the React wiring in `hooks/useCandles.ts`.
 *
 * Honesty rules:
 *  - Only COMPLETE sets are saved (every requested symbol had candles), so a
 *    cached chart is one consistent snapshot, never a mix of partial loads.
 *  - A cached set is used only if it covers every symbol on screen — the
 *    "never draw a partial chart" rule still holds.
 *  - Entries expire per timeframe (a 5-minute chart from yesterday is useless).
 */

/** Compact candle: [t, o, h, l, c, v]. */
type Packed = [number, number, number, number, number, number];

export interface CachedSeries {
  /** ms epoch when this series was saved */
  s: number;
  c: Packed[];
}

/** range → symbol → series */
export type ChartCache = Partial<Record<RangeKey, Record<string, CachedSeries>>>;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** How old a saved chart may be and still be shown (labeled) for each timeframe. */
export const CHART_CACHE_MAX_AGE: Record<RangeKey, number> = {
  "5M": 20 * MIN,
  "10M": 20 * MIN,
  "30M": 20 * MIN,
  "1H": 20 * MIN,
  "4H": 2 * HOUR,
  "1D": 18 * HOUR, // overnight: the last session is what 1D shows anyway
  "1W": 3 * DAY,
  "1M": 7 * DAY,
  "1Y": 7 * DAY,
  MAX: 14 * DAY,
};

const pack = (k: Candle): Packed => [k.t, k.o, k.h, k.l, k.c, k.v];
const unpack = ([t, o, h, l, c, v]: Packed): Candle => ({ t, o, h, l, c, v });

const has = (candles: Record<string, Candle[]> | null | undefined, sym: string) =>
  (candles?.[sym]?.length ?? 0) > 0;

export interface PickedCandles {
  candles: Record<string, Candle[]>;
  /** when the oldest cached series used was saved; null = all fresh */
  cachedAt: number | null;
}

/**
 * What to draw for `symbols` on `range`: fresh data when it covers every
 * symbol; otherwise a saved set that covers every symbol (and isn't too old);
 * otherwise whatever fresh data there is (the caller shows "loading").
 */
export function pickCandles(
  symbols: string[],
  range: RangeKey,
  fresh: Record<string, Candle[]> | null | undefined,
  cache: ChartCache,
  now: number,
): PickedCandles {
  if (symbols.every((s) => has(fresh, s))) return { candles: fresh ?? {}, cachedAt: null };
  const saved = cache[range] ?? {};
  const maxAge = CHART_CACHE_MAX_AGE[range];
  const usable = symbols.every((s) => {
    const e = saved[s];
    return e && e.c.length > 0 && now - e.s <= maxAge;
  });
  if (symbols.length > 0 && usable) {
    const candles: Record<string, Candle[]> = {};
    let oldest = Infinity;
    for (const s of symbols) {
      candles[s] = saved[s].c.map(unpack);
      oldest = Math.min(oldest, saved[s].s);
    }
    return { candles, cachedAt: oldest };
  }
  return { candles: fresh ?? {}, cachedAt: null };
}

/**
 * Saves a fresh load into the cache — only when it's complete for every
 * requested symbol — and drops entries past their timeframe's max age.
 * Returns the same object when nothing changed.
 */
export function saveCandles(
  cache: ChartCache,
  symbols: string[],
  range: RangeKey,
  fresh: Record<string, Candle[]>,
  now: number,
): ChartCache {
  if (symbols.length === 0 || !symbols.every((s) => has(fresh, s))) return cache;
  const next = pruneChartCache(cache, now);
  const forRange = { ...(next[range] ?? {}) };
  for (const s of symbols) forRange[s] = { s: now, c: fresh[s].map(pack) };
  return { ...next, [range]: forRange };
}

/** Drops every entry older than its timeframe's max age. */
export function pruneChartCache(cache: ChartCache, now: number): ChartCache {
  const out: ChartCache = {};
  for (const [range, bySym] of Object.entries(cache) as [RangeKey, Record<string, CachedSeries>][]) {
    const maxAge = CHART_CACHE_MAX_AGE[range];
    if (maxAge === undefined || !bySym) continue;
    const kept = Object.fromEntries(Object.entries(bySym).filter(([, e]) => now - e.s <= maxAge));
    if (Object.keys(kept).length) out[range] = kept;
  }
  return out;
}

/** Shape check for data read back from storage (anything off → empty cache). */
export function parseChartCache(raw: unknown): ChartCache {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: ChartCache = {};
  for (const [range, bySym] of Object.entries(raw as Record<string, unknown>)) {
    if (!(range in CHART_CACHE_MAX_AGE) || !bySym || typeof bySym !== "object") continue;
    const kept: Record<string, CachedSeries> = {};
    for (const [sym, e] of Object.entries(bySym as Record<string, unknown>)) {
      const v = e as Partial<CachedSeries>;
      if (
        typeof v?.s === "number" &&
        Array.isArray(v.c) &&
        v.c.every((p) => Array.isArray(p) && p.length === 6 && p.every((n) => typeof n === "number"))
      ) {
        kept[sym] = { s: v.s, c: v.c as Packed[] };
      }
    }
    if (Object.keys(kept).length) out[range as RangeKey] = kept;
  }
  return out;
}

/** "3 min ago" / "2 h ago" / "yesterday" for the cached-chart label. */
export function cacheAgeLabel(savedAt: number, now: number): string {
  const ms = Math.max(0, now - savedAt);
  if (ms < MIN) return "just now";
  if (ms < HOUR) return `${Math.round(ms / MIN)} min ago`;
  if (ms < DAY) return `${Math.round(ms / HOUR)} h ago`;
  const days = Math.round(ms / DAY);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Timeframes where a delayed feed visibly matters (daily bars barely move in 15 min). */
const DELAY_SHOWN: RangeKey[] = ["4H", "1D", "1W"];

/**
 * The small note under a chart: a saved chart says how old it is; fresh data
 * from a delayed feed (Alpaca's free plan) says by how much. null = nothing to say.
 */
export function chartStatusNote(opts: {
  range: RangeKey;
  cachedAt: number | null;
  delayMinutes?: number;
  now: number;
}): string | null {
  if (opts.cachedAt !== null) return `Chart saved in this browser ${cacheAgeLabel(opts.cachedAt, opts.now)} · updating…`;
  if ((opts.delayMinutes ?? 0) > 0 && DELAY_SHOWN.includes(opts.range)) {
    return `Chart delayed ${opts.delayMinutes} min · prices above are live`;
  }
  return null;
}
