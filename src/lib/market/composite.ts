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

  constructor(
    private readonly primary: MarketDataProvider,
    private readonly candleProvider: CandleSource,
  ) {
    this.id = `${primary.id}+${candleProvider.id}`;
    this.isLive = primary.isLive;
    this.newsLive = primary.newsLive;
  }

  getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    return this.primary.getQuotes(symbols);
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
