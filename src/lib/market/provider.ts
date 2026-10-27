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
 * The single seam between Perch and any market-data vendor.
 *
 * RULE (see CLAUDE.md): nothing outside `src/lib/market/**` may call a data
 * vendor (Finnhub, Twelve Data, etc.) directly. Everything goes through this
 * interface. This is the insurance against a repeat of the IEX Cloud shutdown —
 * swapping vendors means writing one new implementation of this interface, and
 * nothing else changes.
 */
export interface CandleOptions {
  /** aborted when the browser stops waiting (closed tab, switched timeframe) — stop spending rate-limit budget on it */
  signal?: AbortSignal;
}

/** Anything that can serve chart candles: a full provider, or a candles-only vendor (Alpaca). */
export interface CandleSource {
  readonly id: string;
  getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>>;
  /** how many minutes this range's candles lag real time (undefined/0 = live) */
  candleDelayMinutes?(range: RangeKey): number;
}

export interface MarketDataProvider extends CandleSource {
  /** stable id, e.g. "mock", "finnhub", "twelvedata" */
  readonly id: string;
  /** true when price data (quotes/candles) comes from a live vendor */
  readonly isLive: boolean;
  /** true when news comes from a live vendor (can differ from isLive) */
  readonly newsLive: boolean;

  getQuotes(symbols: string[]): Promise<Record<string, Quote>>;
  /** Batched: real vendors are rate-limited, so candles are fetched per request, not per symbol. */
  getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>>;
  getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]>;
  getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]>;
  searchSymbols(query: string): Promise<SymbolInfo[]>;
  getProfile(symbol: string): Promise<CompanyProfile | null>;
  /**
   * Earnings releases for one symbol, roughly the past month through the next
   * three months (upcoming dates + recently reported results). Vendors without
   * earnings data return [] — never invented dates.
   */
  getEarnings(symbol: string): Promise<EarningsEvent[]>;
}
