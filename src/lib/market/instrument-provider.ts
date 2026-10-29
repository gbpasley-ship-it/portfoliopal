import type { CandleOptions, MarketDataProvider } from "./provider";
import type { Candle, CompanyProfile, EarningsEvent, NewsArticle, Quote, RangeKey, SymbolInfo } from "./types";
import { cashQuote, instrumentKind, normalizeSymbol } from "./instruments";

/**
 * Handles what isn't a vendor question before it reaches one (see
 * `instruments.ts`): cash & money-market holdings are $1.00 a share; crypto and
 * non-US listings have no source yet, so they're never sent to a vendor (that
 * would only burn rate-limited credits on a guaranteed miss). Everything else
 * passes through untouched.
 */
export class InstrumentAwareProvider implements MarketDataProvider {
  readonly id: string;
  readonly isLive: boolean;
  readonly newsLive: boolean;

  constructor(private readonly inner: MarketDataProvider) {
    this.id = inner.id;
    this.isLive = inner.isLive;
    this.newsLive = inner.newsLive;
  }

  private static split(symbols: string[]) {
    const vendor: string[] = [];
    const cash: string[] = [];
    for (const raw of symbols) {
      const s = normalizeSymbol(raw);
      if (!s) continue;
      const k = instrumentKind(s);
      if (k === "cash") cash.push(s);
      else if (k === "stock" || k === "fund") vendor.push(s);
    }
    return { vendor: [...new Set(vendor)], cash: [...new Set(cash)] };
  }

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const { vendor, cash } = InstrumentAwareProvider.split(symbols);
    const out: Record<string, Quote> = vendor.length ? await this.inner.getQuotes(vendor) : {};
    const now = Date.now();
    for (const s of cash) out[s] = cashQuote(s, now);
    return out;
  }

  /** Cash, crypto and non-US listings get no candles (the chart draws cash flat). */
  getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>> {
    const { vendor } = InstrumentAwareProvider.split(symbols);
    return vendor.length ? this.inner.getCandles(vendor, range, opts) : Promise.resolve({});
  }

  candleDelayMinutes(range: RangeKey): number {
    return this.inner.candleDelayMinutes?.(range) ?? 0;
  }

  getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    return instrumentKind(symbol) === "stock" ? this.inner.getCompanyNews(symbol, opts) : Promise.resolve([]);
  }

  getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    return this.inner.getMarketNews(opts);
  }

  searchSymbols(query: string): Promise<SymbolInfo[]> {
    return this.inner.searchSymbols(query);
  }

  getProfile(symbol: string): Promise<CompanyProfile | null> {
    const s = normalizeSymbol(symbol);
    const k = instrumentKind(s);
    if (k === "cash") return Promise.resolve({ symbol: s, name: "Cash & money market" });
    if (k === "crypto" || k === "foreign") return Promise.resolve(null);
    return this.inner.getProfile(s);
  }

  /** Only companies report earnings. */
  getEarnings(symbol: string): Promise<EarningsEvent[]> {
    return instrumentKind(symbol) === "stock" ? this.inner.getEarnings(symbol) : Promise.resolve([]);
  }
}
