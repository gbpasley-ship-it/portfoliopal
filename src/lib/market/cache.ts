import "server-only";
import type { MarketDataProvider } from "./provider";
import type {
  Candle,
  CompanyProfile,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "./types";

/**
 * Stale-while-revalidate cache around a live provider.
 *
 * The problem it solves: rate-limited free tiers (Twelve Data = 8 credits/min,
 * 1 credit per symbol). Without caching, every poll and every client re-fetches
 * per-symbol and blows the budget → 429s → empty data. This cache:
 *   - serves per-symbol quotes/candles from memory within a TTL (so polling is
 *     cheap and only a cache miss hits the vendor),
 *   - on a vendor error (429/network), serves the last-known value instead of
 *     failing — so a rate limit degrades to slightly-stale prices, never $0.
 *
 * Per-instance, in-memory; resets on redeploy. Fine for an MVP.
 */
// QUOTE_TTL is intentionally longer than the client's 60s quote poll, so most
// polls are served from cache (no vendor credit) — leaving rate-limit budget for
// the chart's candle requests. Prices stay ~90s fresh, which is fine here.
const QUOTE_TTL = 90_000; // 90s
const CANDLE_TTL = 5 * 60_000; // 5 min

interface Entry<T> {
  value: T;
  expires: number;
}

function clean(symbols: string[]): string[] {
  return [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
}

export class CachedProvider implements MarketDataProvider {
  readonly id: string;
  readonly isLive: boolean;
  readonly newsLive: boolean;

  private quoteCache = new Map<string, Entry<Quote>>();
  private candleCache = new Map<string, Entry<Candle[]>>();

  constructor(private readonly inner: MarketDataProvider) {
    this.id = inner.id;
    this.isLive = inner.isLive;
    this.newsLive = inner.newsLive;
  }

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const now = Date.now();
    const out: Record<string, Quote> = {};
    const missing: string[] = [];

    for (const sym of clean(symbols)) {
      const hit = this.quoteCache.get(sym);
      if (hit && hit.expires > now) out[sym] = hit.value;
      else missing.push(sym);
    }
    if (missing.length === 0) return out;

    try {
      const fetched = await this.inner.getQuotes(missing);
      for (const sym of missing) {
        if (fetched[sym]) {
          this.quoteCache.set(sym, { value: fetched[sym], expires: now + QUOTE_TTL });
          out[sym] = fetched[sym];
        } else {
          const stale = this.quoteCache.get(sym);
          if (stale) out[sym] = stale.value; // per-symbol error → last known
        }
      }
    } catch (err) {
      // Vendor error (e.g. 429): serve stale for anything we've seen before.
      let served = false;
      for (const sym of missing) {
        const stale = this.quoteCache.get(sym);
        if (stale) {
          out[sym] = stale.value;
          served = true;
        }
      }
      if (!served && Object.keys(out).length === 0) throw err;
    }
    return out;
  }

  async getCandles(symbols: string[], range: RangeKey): Promise<Record<string, Candle[]>> {
    const now = Date.now();
    const out: Record<string, Candle[]> = {};
    const missing: string[] = [];

    for (const sym of clean(symbols)) {
      const key = `${range}|${sym}`;
      const hit = this.candleCache.get(key);
      if (hit && hit.expires > now) out[sym] = hit.value;
      else missing.push(sym);
    }
    if (missing.length === 0) return out;

    try {
      const fetched = await this.inner.getCandles(missing, range);
      for (const sym of missing) {
        const key = `${range}|${sym}`;
        if (fetched[sym] && fetched[sym].length > 0) {
          this.candleCache.set(key, { value: fetched[sym], expires: now + CANDLE_TTL });
          out[sym] = fetched[sym];
        } else {
          const stale = this.candleCache.get(key);
          if (stale) out[sym] = stale.value;
        }
      }
    } catch (err) {
      let served = false;
      for (const sym of missing) {
        const stale = this.candleCache.get(`${range}|${sym}`);
        if (stale) {
          out[sym] = stale.value;
          served = true;
        }
      }
      if (!served && Object.keys(out).length === 0) throw err;
    }
    return out;
  }

  // News / search / profile are not the rate-limit hot path — pass through.
  getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.inner.getCompanyNews(symbol, opts);
  }
  getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.inner.getMarketNews(opts);
  }
  searchSymbols(query: string): Promise<SymbolInfo[]> {
    return this.inner.searchSymbols(query);
  }
  getProfile(symbol: string): Promise<CompanyProfile | null> {
    return this.inner.getProfile(symbol);
  }
}
