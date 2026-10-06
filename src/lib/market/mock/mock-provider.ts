import type { MarketDataProvider } from "../provider";
import type {
  Candle,
  CompanyProfile,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "../types";
import { buildCandles, nextEarnings, quoteParts } from "./price-model";
import { companyNews, marketNews } from "./news-model";
import { getSymbolInfo, searchUniverse } from "./universe";

/**
 * Demo provider. Generates deterministic, self-consistent prices, candles and
 * (clearly synthetic) news so the whole app works with zero API keys. Swap this
 * for a live vendor by writing another MarketDataProvider — nothing else changes.
 */
export class MockProvider implements MarketDataProvider {
  readonly id = "mock";
  readonly isLive = false;
  readonly newsLive = false;

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const now = Date.now();
    const out: Record<string, Quote> = {};
    for (const raw of symbols) {
      const symbol = raw.trim().toUpperCase();
      if (!symbol) continue;
      const { price, previousClose } = quoteParts(symbol, now);
      const dayChange = price - previousClose;
      out[symbol] = {
        symbol,
        name: getSymbolInfo(symbol).name,
        price,
        previousClose,
        dayChange,
        dayChangePct: previousClose ? dayChange / previousClose : 0,
        currency: "USD",
        time: now,
      };
    }
    return out;
  }

  async getCandles(symbols: string[], range: RangeKey): Promise<Record<string, Candle[]>> {
    const out: Record<string, Candle[]> = {};
    // One clock reading for the whole request, so every symbol shares the same
    // time grid (the portfolio chart aligns holdings by timestamp).
    const now = Date.now();
    for (const raw of symbols) {
      const symbol = raw.trim().toUpperCase();
      if (!symbol) continue;
      out[symbol] = buildCandles(symbol, range, now);
    }
    return out;
  }

  async getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    return companyNews(symbol.trim().toUpperCase(), opts?.limit ?? 8);
  }

  async getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    return marketNews(opts?.limit ?? 10);
  }

  async searchSymbols(query: string): Promise<SymbolInfo[]> {
    return searchUniverse(query);
  }

  async getProfile(symbol: string): Promise<CompanyProfile | null> {
    const sym = symbol.trim().toUpperCase();
    if (!sym) return null;
    const info = getSymbolInfo(sym);
    return { ...info, nextEarnings: nextEarnings(sym) };
  }
}
