import "server-only";
import type { MarketDataProvider } from "../provider";
import type {
  Candle,
  CompanyProfile,
  EarningsEvent,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "../types";
import { isFinanceStory, mapEarnings, mapNews, mapProfile, mapQuote, mapSearch, nextEarningsFrom } from "./map";

/**
 * Finnhub (https://finnhub.io) — free tier: 60 calls/min, no tight daily cap,
 * real-time US quotes and real company/market news. This is the frequent-data
 * source (quotes/news/profile) in the hybrid; charts (candles) come from
 * Twelve Data via the composite. `/quote` is one symbol per call, so quotes are
 * fetched in parallel; the cache layer keeps the call volume low.
 */
const BASE = "https://finnhub.io/api/v1";
const DAY = 24 * 60 * 60 * 1000;

function ymd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

const RESOLUTION: Record<RangeKey, { resolution: string; spanMs: number }> = {
  "5M": { resolution: "1", spanMs: 5 * 60_000 },
  "10M": { resolution: "1", spanMs: 10 * 60_000 },
  "30M": { resolution: "1", spanMs: 30 * 60_000 },
  "1H": { resolution: "1", spanMs: 60 * 60_000 },
  "4H": { resolution: "5", spanMs: 4 * 60 * 60_000 },
  "1D": { resolution: "5", spanMs: DAY },
  "1W": { resolution: "30", spanMs: 7 * DAY },
  "1M": { resolution: "D", spanMs: 30 * DAY },
  "1Y": { resolution: "D", spanMs: 365 * DAY },
  MAX: { resolution: "W", spanMs: 5 * 365 * DAY },
};

export class FinnhubProvider implements MarketDataProvider {
  readonly id = "finnhub";
  readonly isLive = true;
  readonly newsLive = true;

  constructor(private readonly apiKey: string) {}

  private async get(path: string, params: Record<string, string | number>): Promise<unknown> {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    url.searchParams.set("token", this.apiKey);
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`Finnhub HTTP ${res.status}`);
    return res.json();
  }

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const uniq = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
    const out: Record<string, Quote> = {};
    // One symbol the free tier won't serve (e.g. a mutual fund → HTTP 403) must
    // not sink the rest; only fail the batch when nothing came back (a 429,
    // say), so the cache layer can serve stale prices.
    let firstError: unknown = null;
    await Promise.all(
      uniq.map(async (sym) => {
        try {
          const raw = await this.get("/quote", { symbol: sym });
          const q = mapQuote(raw, sym);
          if (q) out[sym] = q;
        } catch (e) {
          firstError ??= e;
        }
      }),
    );
    if (firstError && Object.keys(out).length === 0) throw firstError;
    return out;
  }

  async getCandles(symbols: string[], range: RangeKey): Promise<Record<string, Candle[]>> {
    const cfg = RESOLUTION[range];
    const to = Math.floor(Date.now() / 1000);
    const from = to - Math.floor(cfg.spanMs / 1000);
    const uniq = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
    const out: Record<string, Candle[]> = {};
    await Promise.all(
      uniq.map(async (sym) => {
        try {
          const raw = (await this.get("/stock/candle", {
            symbol: sym,
            resolution: cfg.resolution,
            from,
            to,
          })) as { s?: string; t?: number[]; o?: number[]; h?: number[]; l?: number[]; c?: number[]; v?: number[] };
          if (raw?.s !== "ok" || !Array.isArray(raw.t)) {
            out[sym] = [];
            return;
          }
          out[sym] = raw.t.map((t, i) => ({
            t: t * 1000,
            o: raw.o?.[i] ?? 0,
            h: raw.h?.[i] ?? 0,
            l: raw.l?.[i] ?? 0,
            c: raw.c?.[i] ?? 0,
            v: raw.v?.[i] ?? 0,
          }));
        } catch {
          // free tier may not include candles — degrade to empty (charts show a
          // "not enough data" state; in the hybrid, Twelve Data supplies candles)
          out[sym] = [];
        }
      }),
    );
    return out;
  }

  async getCompanyNews(symbol: string, opts?: { limit?: number }): Promise<NewsArticle[]> {
    const sym = symbol.trim().toUpperCase();
    const now = Date.now();
    const raw = await this.get("/company-news", {
      symbol: sym,
      from: ymd(now - 7 * DAY),
      to: ymd(now),
    });
    return mapNews(raw, sym, opts?.limit ?? 8);
  }

  async getMarketNews(opts?: { limit?: number }): Promise<NewsArticle[]> {
    const raw = await this.get("/news", { category: "general" });
    // Map everything (the feed is ~100 items), drop non-market stories, then limit.
    const all = mapNews(raw, undefined, Number.MAX_SAFE_INTEGER);
    return all.filter((a) => isFinanceStory(a.headline, a.summary)).slice(0, opts?.limit ?? 10);
  }

  async searchSymbols(query: string): Promise<SymbolInfo[]> {
    const q = query.trim();
    if (!q) return [];
    const json = await this.get("/search", { q });
    return mapSearch(json);
  }

  async getEarnings(symbol: string): Promise<EarningsEvent[]> {
    const sym = symbol.trim().toUpperCase();
    if (!sym) return [];
    const now = Date.now();
    const json = await this.get("/calendar/earnings", { symbol: sym, from: ymd(now - 30 * DAY), to: ymd(now + 90 * DAY) });
    return mapEarnings(json, sym);
  }

  async getProfile(symbol: string): Promise<CompanyProfile | null> {
    const sym = symbol.trim().toUpperCase();
    if (!sym) return null;
    const now = Date.now();
    const [profile, earnings] = await Promise.all([
      this.get("/stock/profile2", { symbol: sym }).catch(() => ({})),
      this.get("/calendar/earnings", { symbol: sym, from: ymd(now), to: ymd(now + 90 * DAY) }).catch(
        () => ({}),
      ),
    ]);
    return mapProfile(profile, sym, nextEarningsFrom(earnings, now));
  }
}
