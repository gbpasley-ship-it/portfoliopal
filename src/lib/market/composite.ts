import "server-only";
import type { CandleOptions, CandleSource, MarketDataProvider } from "./provider";
import type {
  Candle,
  CompanyProfile,
  EarningsEvent,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "./types";
import { instrumentKind } from "./instruments";

/** Mutual funds reprice once a day; their fallback quotes are reused this long. */
const FUND_QUOTE_TTL = 30 * 60_000;

/**
 * Routes each capability to the best provider:
 *   - quotes / news / search / profile → `primary` (Finnhub: 60/min, no tight
 *     daily cap, real quotes + real news)
 *   - candles → `candleProvider` (Twelve Data: heavier per-request budget, so
 *     charts are fetched rarely and cached hard by the cache layer)
 *
 * This is how we work around the free-tier limits — no single small tier has to
 * serve both frequent quotes and per-symbol charts.
 */
export class CompositeProvider implements MarketDataProvider {
  readonly id: string;
  readonly isLive: boolean;
  readonly newsLive: boolean;

  /** Mutual-fund quotes from `fundQuotes`, by symbol (null = it has none). */
  private readonly fundCache = new Map<string, { quote: Quote | null; expires: number }>();

  constructor(
    private readonly primary: MarketDataProvider,
    private readonly candleProvider: CandleSource,
    /**
     * Where mutual-fund prices come from when `primary` has none (Finnhub's
     * free tier doesn't serve funds; Twelve Data has their daily NAV).
     */
    private readonly fundQuotes?: Pick<MarketDataProvider, "getQuotes">,
  ) {
    this.id = `${primary.id}+${candleProvider.id}`;
    this.isLive = primary.isLive;
    this.newsLive = primary.newsLive;
  }

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    if (!this.fundQuotes) return this.primary.getQuotes(symbols);
    // A request of only funds fails outright at Finnhub (403 each) — that's
    // exactly the case the fallback is for, so hold the error until after it.
    let primaryError: unknown = null;
    const out = await this.primary.getQuotes(symbols).catch((e: unknown) => {
      primaryError = e;
      return {} as Record<string, Quote>;
    });
    const funds = symbols.filter((s) => !out[s] && instrumentKind(s) === "fund");
    if (funds.length === 0) {
      if (primaryError) throw primaryError;
      return out;
    }

    const now = Date.now();
    const need: string[] = [];
    for (const s of funds) {
      const hit = this.fundCache.get(s);
      if (hit && hit.expires > now) {
        if (hit.quote) out[s] = hit.quote;
      } else need.push(s);
    }
    if (need.length) {
      try {
        const got = await this.fundQuotes.getQuotes(need);
        // A fund prices once a day: reuse for a while (and remember misses),
        // so polling doesn't spend the fallback's per-minute credits.
        for (const s of need) {
          this.fundCache.set(s, { quote: got[s] ?? null, expires: now + FUND_QUOTE_TTL });
          if (got[s]) out[s] = got[s];
        }
      } catch {
        // Fallback rate-limited or down: those funds stay unknown ("—") this round.
      }
    }
    if (primaryError && Object.keys(out).length === 0) throw primaryError;
    return out;
  }
  getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>> {
    return this.candleProvider.getCandles(symbols, range, opts);
  }
  candleDelayMinutes(range: RangeKey): number {
    return this.candleProvider.candleDelayMinutes?.(range) ?? 0;
  }
  getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.primary.getCompanyNews(symbol, opts);
  }
  getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.primary.getMarketNews(opts);
  }
  searchSymbols(query: string): Promise<SymbolInfo[]> {
    return this.primary.searchSymbols(query);
  }
  getProfile(symbol: string): Promise<CompanyProfile | null> {
    return this.primary.getProfile(symbol);
  }

  getEarnings(symbol: string): Promise<EarningsEvent[]> {
    return this.primary.getEarnings(symbol);
  }
}
