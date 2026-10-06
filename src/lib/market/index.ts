import "server-only";
import type { MarketDataProvider } from "./provider";
import { MockProvider } from "./mock/mock-provider";
import { TwelveDataProvider } from "./twelvedata/twelvedata-provider";
import { FinnhubProvider } from "./finnhub/finnhub-provider";
import { CompositeProvider } from "./composite";
import { CachedProvider } from "./cache";

/**
 * Provider factory — the ONLY place vendors are chosen. Live data uses a hybrid
 * to work around free-tier limits:
 *   - FINNHUB_API_KEY  → real-time quotes + real news (60/min, no tight daily cap)
 *   - TWELVE_DATA_API_KEY → chart candles (shared base series, rate-limited)
 * With both keys, quotes/news come from Finnhub and candles from Twelve Data.
 * With one key, that provider does everything. With neither, the mock provider.
 * Everything is wrapped in a stale-while-revalidate cache.
 */
let cached: MarketDataProvider | null = null;

export function getProvider(): MarketDataProvider {
  if (cached) return cached;

  const finnhubKey = process.env.FINNHUB_API_KEY?.trim();
  const twelveKey = process.env.TWELVE_DATA_API_KEY?.trim();

  if (!finnhubKey && !twelveKey) {
    cached = new MockProvider();
    return cached;
  }

  const finnhub = finnhubKey ? new FinnhubProvider(finnhubKey) : null;
  const twelve = twelveKey ? new TwelveDataProvider(twelveKey) : null;

  const primary = finnhub ?? twelve!; // quotes / news / profile / search
  const candleSource = twelve ?? finnhub!; // candles (Twelve Data preferred)
  const live =
    primary === candleSource ? primary : new CompositeProvider(primary, candleSource);

  cached = new CachedProvider(live);
  return cached;
}

export type { MarketDataProvider } from "./provider";
