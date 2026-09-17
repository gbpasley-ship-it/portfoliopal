import "server-only";
import type { MarketDataProvider } from "./provider";
import { MockProvider } from "./mock/mock-provider";
import { TwelveDataProvider } from "./twelvedata/twelvedata-provider";
import { CachedProvider } from "./cache";

/**
 * Provider factory. This is the ONLY place that decides which vendor is active.
 *
 * If `TWELVE_DATA_API_KEY` is set (server-side only), live prices/candles come
 * from Twelve Data; otherwise the app runs on the deterministic mock provider.
 * The "Demo data" badge and footer copy derive from `provider.isLive` /
 * `provider.newsLive` at runtime, so no other file needs to change to go live.
 *
 * To add a news/earnings vendor later: implement MarketDataProvider (e.g.
 * FinnhubProvider) and compose it here — no caller changes required.
 */
let cached: MarketDataProvider | null = null;

export function getProvider(): MarketDataProvider {
  if (cached) return cached;
  const key = process.env.TWELVE_DATA_API_KEY?.trim();
  // Wrap the live vendor in a stale-while-revalidate cache so polling and
  // multiple clients don't each burn the (tiny) free-tier rate limit.
  cached = key ? new CachedProvider(new TwelveDataProvider(key)) : new MockProvider();
  return cached;
}

export type { MarketDataProvider } from "./provider";
