import "server-only";
import type { CandleSource, MarketDataProvider } from "./provider";
import { MockProvider } from "./mock/mock-provider";
import { TwelveDataProvider } from "./twelvedata/twelvedata-provider";
import { FinnhubProvider } from "./finnhub/finnhub-provider";
import { AlpacaProvider } from "./alpaca/alpaca-provider";
import { isAlpacaRange } from "./alpaca/map";
import { CandleRouter } from "./candle-router";
import { CompositeProvider } from "./composite";
import { CachedProvider } from "./cache";
import { InstrumentAwareProvider } from "./instrument-provider";

/**
 * Provider factory — the ONLY place vendors are chosen. Live data uses a hybrid
 * to work around free-tier limits:
 *   - FINNHUB_API_KEY  → real-time quotes + real news (60/min, no tight daily cap)
 *   - ALPACA_API_KEY_ID + ALPACA_API_SECRET_KEY → chart candles for 4H–MAX
 *     (whole portfolio in one call, 15 min delayed); Twelve Data covers the
 *     minute-level timeframes and stands in if Alpaca fails
 *   - TWELVE_DATA_API_KEY → chart candles (8 symbols/min) where Alpaca doesn't
 * With one key, that provider does everything it can. With none, the mock provider.
 * Everything is wrapped in a stale-while-revalidate cache.
 */
let cached: MarketDataProvider | null = null;

export function getProvider(): MarketDataProvider {
  if (cached) return cached;

  const finnhubKey = process.env.FINNHUB_API_KEY?.trim();
  const twelveKey = process.env.TWELVE_DATA_API_KEY?.trim();
  const alpacaId = process.env.ALPACA_API_KEY_ID?.trim();
  const alpacaSecret = process.env.ALPACA_API_SECRET_KEY?.trim();

  if (!finnhubKey && !twelveKey) {
    cached = new InstrumentAwareProvider(new MockProvider());
    return cached;
  }

  const finnhub = finnhubKey ? new FinnhubProvider(finnhubKey) : null;
  const twelve = twelveKey ? new TwelveDataProvider(twelveKey) : null;

  const primary = finnhub ?? twelve!; // quotes / news / profile / search
  const minuteCandles: CandleSource = twelve ?? finnhub!; // candles (Twelve Data preferred)
  const candleSource: CandleSource =
    alpacaId && alpacaSecret
      ? new CandleRouter(new AlpacaProvider(alpacaId, alpacaSecret), minuteCandles, isAlpacaRange)
      : minuteCandles;
  // Mutual funds: Finnhub's free tier won't quote them; Twelve Data has their daily NAV.
  const fundQuotes = finnhub && twelve ? twelve : undefined;
  const live =
    primary === candleSource && !fundQuotes ? primary : new CompositeProvider(primary, candleSource, fundQuotes);

  // Cash at $1.00; crypto & non-US listings never reach a vendor (instruments.ts).
  cached = new CachedProvider(new InstrumentAwareProvider(live));
  return cached;
}

export type { MarketDataProvider } from "./provider";
