import type { MarketDataProvider } from "../provider";
import type {
  Candle,
  CompanyProfile,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "../types";
import { MockProvider } from "../mock/mock-provider";
import {
  parseQuotesResponse,
  parseSearchResponse,
  parseTimeSeriesResponse,
  rangeToInterval,
} from "./map";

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

  async getCandles(symbols: string[], range: RangeKey): Promise<Record<string, Candle[]>> {
    const uniq = TwelveDataProvider.clean(symbols);
    if (uniq.length === 0) return {};
    const { interval, outputsize } = rangeToInterval(range);
    const json = (await this.get("/time_series", {
      symbol: uniq.join(","),
      interval,
      outputsize,
      order: "desc",
    })) as { status?: string; message?: string };
    if (json && json.status === "error") {
      throw new Error(json.message || "Twelve Data time_series request failed");
    }
    return parseTimeSeriesResponse(json, uniq);
  }

  async searchSymbols(query: string): Promise<SymbolInfo[]> {
    const q = query.trim();
    if (!q) return [];
    const json = await this.get("/symbol_search", { symbol: q, outputsize: 12 });
    return parseSearchResponse(json);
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
