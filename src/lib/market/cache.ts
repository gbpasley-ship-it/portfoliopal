import "server-only";
import type { CandleOptions, MarketDataProvider } from "./provider";
import type {
  Candle,
  CompanyProfile,
  EarningsEvent,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "./types";

/**
 * Stale-while-revalidate cache around a live provider.
 *
 * Solves rate-limited free tiers: serves per-symbol data from memory within a
 * TTL (so polling and multiple users are cheap), and on a vendor error (429 /
 * network) serves the last-known value instead of failing — a rate limit
 * degrades to slightly-stale data, never $0 or a broken page. Per-instance,
 * in-memory; shared across all users of this server; resets on redeploy.
 */
const QUOTE_TTL = 30_000; // 30s — Finnhub is real-time and 60/min, so keep fresh
// 1 min. Twelve Data's credit budget is protected inside TwelveDataProvider
// (shared base series with per-interval TTLs + a rate limiter); a long TTL here
// would just make the short timeframes (5M, 10M…) stale.
const CANDLE_TTL = 60_000;
const NEWS_TTL = 10 * 60_000; // 10 min
const PROFILE_TTL = 6 * 60 * 60_000; // 6h — names/sectors/earnings change rarely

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
  private newsCache = new Map<string, Entry<NewsArticle[]>>();
  private profileCache = new Map<string, Entry<CompanyProfile | null>>();
  private earningsCache = new Map<string, Entry<EarningsEvent[]>>();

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
          if (stale) out[sym] = stale.value;
        }
      }
    } catch (err) {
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

  async getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>> {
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
      const fetched = await this.inner.getCandles(missing, range, opts);
      for (const sym of missing) {
        const key = `${range}|${sym}`;
        if (fetched[sym] && fetched[sym].length > 0) {
          this.candleCache.set(key, { value: fetched[sym], expires: now + CANDLE_TTL });
          out[sym] = fetched[sym];
        } else {
          const stale = this.candleCache.get(key);
          out[sym] = stale ? stale.value : (fetched[sym] ?? []);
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

  candleDelayMinutes(range: RangeKey): number {
    return this.inner.candleDelayMinutes?.(range) ?? 0;
  }

  private async cachedNews(key: string, fetcher: () => Promise<NewsArticle[]>): Promise<NewsArticle[]> {
    const now = Date.now();
    const hit = this.newsCache.get(key);
    if (hit && hit.expires > now) return hit.value;
    try {
      const value = await fetcher();
      this.newsCache.set(key, { value, expires: now + NEWS_TTL });
      return value;
    } catch (err) {
      if (hit) return hit.value; // serve stale on error
      throw err;
    }
  }

  getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    const sym = symbol.trim().toUpperCase();
    return this.cachedNews(`co|${sym}|${opts?.limit ?? 8}`, () =>
      this.inner.getCompanyNews(sym, opts),
    );
  }

  getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.cachedNews(`mkt|${opts?.limit ?? 10}`, () => this.inner.getMarketNews(opts));
  }

  searchSymbols(query: string): Promise<SymbolInfo[]> {
    return this.inner.searchSymbols(query); // user-typed, low volume — no cache
  }

  /** Earnings dates change rarely — same 6h TTL as profiles; stale on error. */
  async getEarnings(symbol: string): Promise<EarningsEvent[]> {
    const sym = symbol.trim().toUpperCase();
    const now = Date.now();
    const hit = this.earningsCache.get(sym);
    if (hit && hit.expires > now) return hit.value;
    try {
      const value = await this.inner.getEarnings(sym);
      this.earningsCache.set(sym, { value, expires: now + PROFILE_TTL });
      return value;
    } catch (err) {
      if (hit) return hit.value;
      throw err;
    }
  }

  async getProfile(symbol: string): Promise<CompanyProfile | null> {
    const sym = symbol.trim().toUpperCase();
    const now = Date.now();
    const hit = this.profileCache.get(sym);
    if (hit && hit.expires > now) return hit.value;
    try {
      const value = await this.inner.getProfile(sym);
      this.profileCache.set(sym, { value, expires: now + PROFILE_TTL });
      return value;
    } catch (err) {
      if (hit) return hit.value;
      throw err;
    }
  }
}
