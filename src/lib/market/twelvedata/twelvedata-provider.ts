import type { CandleOptions, MarketDataProvider } from "../provider";
import type {
  Candle,
  CompanyProfile,
  EarningsEvent,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "../types";
import { MockProvider } from "../mock/mock-provider";
import {
  BASE_SERIES,
  parseQuotesResponse,
  parseSearchResponse,
  parseTimeSeriesResponse,
  rangeToInterval,
  sliceForRange,
} from "./map";
import { CreditLimiter } from "./limiter";

/** Longest a single chart request will wait for rate-limit credits. */
const MAX_WAIT_MS = 20_000;

/**
 * Live market data from Twelve Data (https://twelvedata.com) — real exchange
 * quotes and intraday/historical candles across all Perch timeframes.
 *
 * Prices are live; NEWS is not: Twelve Data's free tier has no reliable news
 * feed, so company/market news still comes from the mock provider (and stays
 * badged as sample data). Wiring Finnhub for live news/earnings is the next step.
 */
export class TwelveDataProvider implements MarketDataProvider {
  readonly id = "twelvedata";
  readonly isLive = true;
  readonly newsLive = false;

  private readonly base = "https://api.twelvedata.com";
  private readonly news = new MockProvider();
  /** One limiter per key, shared by every request on this server instance. */
  private readonly limiter = new CreditLimiter(8, 60_000);
  /** Downloaded base series, keyed `${interval}|${symbol}`. */
  private readonly series = new Map<string, { candles: Candle[]; expires: number }>();

  constructor(private readonly apiKey: string) {}

  private async get(path: string, params: Record<string, string | number>): Promise<unknown> {
    const url = new URL(this.base + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    url.searchParams.set("apikey", this.apiKey);
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`Twelve Data HTTP ${res.status}`);
    return res.json();
  }

  private static clean(symbols: string[]): string[] {
    return [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
  }

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const uniq = TwelveDataProvider.clean(symbols);
    if (uniq.length === 0) return {};
    const json = (await this.get("/quote", { symbol: uniq.join(",") })) as {
      status?: string;
      message?: string;
    };
    if (json && json.status === "error") {
      throw new Error(json.message || "Twelve Data quote request failed");
    }
    return parseQuotesResponse(json, uniq);
  }

  /**
   * Candles under the free tier's 8-credits/minute cap (1 credit per symbol):
   * timeframes are cut from shared base series that are reused for their TTL,
   * and downloads are batched and throttled by `limiter`. If the budget can't
   * cover every symbol within MAX_WAIT_MS, the rest are simply left out — the
   * caller treats them as "not loaded yet" and retries, never as zero.
   */
  async getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>> {
    const uniq = TwelveDataProvider.clean(symbols);
    if (uniq.length === 0) return {};
    const { interval, outputsize } = rangeToInterval(range);
    const ttl = BASE_SERIES[interval].ttlMs;

    const base: Record<string, Candle[]> = {};
    const missing: string[] = [];
    for (const sym of uniq) {
      const hit = this.series.get(`${interval}|${sym}`);
      if (hit && hit.expires > Date.now()) base[sym] = hit.candles;
      else missing.push(sym);
    }

    const started = Date.now();
    let firstError: unknown = null;
    while (missing.length) {
      // Spend whatever credits are free now rather than waiting for a full
      // batch — leftover credits go straight to the next waiting chart.
      const n = await this.acquireUpTo(Math.min(this.limiter.perWindow, missing.length), started, opts?.signal);
      if (n === 0) {
        if (opts?.signal?.aborted) break; // nobody is waiting for these any more
        console.warn(`[twelvedata] ${interval}: out of credits, ${missing.length} symbol(s) left for next time`);
        break;
      }
      const batch = missing.splice(0, n);
      try {
        const json = (await this.get("/time_series", {
          symbol: batch.join(","),
          interval,
          outputsize,
          order: "desc",
        })) as { status?: string; message?: string; code?: number };
        if (json && json.status === "error") {
          if (json.code === 429) this.limiter.block(Date.now());
          console.warn(`[twelvedata] time_series ${interval} [${batch.join(",")}]: ${json.code} ${json.message}`);
          throw new Error(json.message || "Twelve Data time_series request failed");
        }
        const parsed = parseTimeSeriesResponse(json, batch);
        for (const sym of batch) {
          const raw = (batch.length === 1 ? json : (json as Record<string, unknown>)[sym]) as
            | { status?: string; code?: number }
            | undefined;
          if (raw?.status === "error") {
            console.warn(`[twelvedata] time_series ${interval} ${sym}: ${raw.code} ${(raw as { message?: string }).message}`);
          }
          if (raw?.status === "error" && raw.code === 429) {
            this.limiter.block(Date.now()); // per-symbol rate limit: retry later, don't cache
            continue;
          }
          // Cache empty results too (unknown/delisted ticker) so a bad symbol
          // doesn't spend a credit on every chart load.
          const candles = parsed[sym] ?? [];
          this.series.set(`${interval}|${sym}`, { candles, expires: Date.now() + ttl });
          base[sym] = candles;
        }
      } catch (e) {
        if (e instanceof Error && /HTTP 429/.test(e.message)) this.limiter.block(Date.now());
        firstError ??= e;
        break;
      }
    }

    // Nothing at all to return → surface the error so the cache layer can
    // serve stale data (or the route can report it).
    if (Object.keys(base).length === 0 && firstError) throw firstError;

    const out: Record<string, Candle[]> = {};
    for (const [sym, candles] of Object.entries(base)) out[sym] = sliceForRange(candles, range);
    return out;
  }

  /**
   * Waits (up to MAX_WAIT_MS since `started`) for at least one credit, then
   * claims as many as are free, up to `max`. Returns how many it claimed (0 =
   * gave up, or the caller went away).
   */
  private async acquireUpTo(max: number, started: number, signal?: AbortSignal): Promise<number> {
    for (;;) {
      if (signal?.aborted) return 0;
      const now = Date.now();
      const n = Math.min(max, this.limiter.available(now));
      if (n > 0) {
        this.limiter.take(n, now);
        return n;
      }
      const wait = this.limiter.waitFor(1, now);
      if (now + wait - started > MAX_WAIT_MS) return 0;
      await new Promise((r) => setTimeout(r, wait + 50));
    }
  }

  async searchSymbols(query: string): Promise<SymbolInfo[]> {
    const q = query.trim();
    if (!q) return [];
    const json = await this.get("/symbol_search", { symbol: q, outputsize: 12 });
    return parseSearchResponse(json);
  }

  /** Twelve Data free tier has no earnings calendar — return nothing rather than invent dates. */
  async getEarnings(): Promise<EarningsEvent[]> {
    return [];
  }

  async getProfile(symbol: string): Promise<CompanyProfile | null> {
    const sym = symbol.trim().toUpperCase();
    if (!sym) return null;
    // Names arrive with the quote; the free tier has no earnings/sector feed, so
    // this stays minimal rather than fabricating data. Earnings-based insights
    // simply don't fire in live mode until a news/earnings provider is added.
    return { symbol: sym, name: sym };
  }

  getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.news.getCompanyNews(symbol, opts);
  }

  getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.news.getMarketNews(opts);
  }
}
