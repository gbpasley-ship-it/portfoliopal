import type { CandleOptions, CandleSource } from "../provider";
import type { Candle, RangeKey } from "../types";
import { CreditLimiter } from "../twelvedata/limiter";
import { ALPACA_RANGES, ALPACA_SERIES, addBarsPage, finishSeries, sliceAlpaca, type AlpacaTimeframe } from "./map";

/** Alpaca's free plan allows 200 calls/minute; stay under it. */
const CALLS_PER_MINUTE = 150;
const MAX_WAIT_MS = 20_000;
/** Free plan: the newest 15 minutes of consolidated (SIP) data are withheld. */
export const ALPACA_DELAY_MINUTES = 15;

/**
 * Chart candles from Alpaca's market-data API (free "Basic" plan): bars from
 * every US exchange (SIP feed), 15 minutes delayed, for any number of symbols
 * in ONE request — so a whole portfolio's chart costs one call, not one call
 * per holding. Serves 4H, 1D, 1W, 1M, 1Y and MAX (see `ALPACA_RANGES`); the
 * minute-level timeframes stay with Twelve Data, where a 15-minute delay
 * would make them meaningless.
 */
export class AlpacaProvider implements CandleSource {
  readonly id = "alpaca";
  private readonly base = "https://data.alpaca.markets/v2/stocks/bars";
  private readonly limiter = new CreditLimiter(CALLS_PER_MINUTE, 60_000);
  /** Downloaded base series, keyed `${timeframe}|${symbol}`. */
  private readonly series = new Map<string, { candles: Candle[]; expires: number }>();

  constructor(
    private readonly keyId: string,
    private readonly secret: string,
  ) {}

  candleDelayMinutes(): number {
    return ALPACA_DELAY_MINUTES;
  }

  async getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>> {
    const spec = ALPACA_RANGES[range];
    if (!spec) throw new Error(`Alpaca doesn't serve the ${range} timeframe`);
    const uniq = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))];
    const { timeframe } = spec;
    const now = Date.now();

    const base: Record<string, Candle[]> = {};
    const missing: string[] = [];
    for (const sym of uniq) {
      const hit = this.series.get(`${timeframe}|${sym}`);
      if (hit && hit.expires > now) base[sym] = hit.candles;
      else missing.push(sym);
    }

    if (missing.length) {
      const fetched = await this.download(missing, timeframe, opts?.signal);
      const expires = Date.now() + ALPACA_SERIES[timeframe].ttlMs;
      for (const sym of missing) {
        // Empty = Alpaca has no bars for it (unknown ticker): cache that too,
        // so a bad symbol doesn't cost a call on every chart load.
        this.series.set(`${timeframe}|${sym}`, { candles: fetched[sym] ?? [], expires });
        base[sym] = fetched[sym] ?? [];
      }
    }

    const out: Record<string, Candle[]> = {};
    for (const [sym, candles] of Object.entries(base)) out[sym] = sliceAlpaca(candles, range);
    return out;
  }

  /** One base series for all `symbols`, following pagination. Throws on any failure (the cache layer serves stale). */
  private async download(symbols: string[], timeframe: AlpacaTimeframe, signal?: AbortSignal): Promise<Record<string, Candle[]>> {
    const { lookbackMs, intraday } = ALPACA_SERIES[timeframe];
    const start = new Date(Date.now() - lookbackMs).toISOString();
    const raw: Record<string, Candle[]> = {};
    const started = Date.now();
    let pageToken: string | null = null;
    for (let page = 0; page < 20; page++) {
      await this.acquire(started, signal);
      const url = new URL(this.base);
      url.searchParams.set("symbols", symbols.join(","));
      url.searchParams.set("timeframe", timeframe);
      url.searchParams.set("start", start);
      url.searchParams.set("limit", "10000");
      url.searchParams.set("adjustment", "split");
      url.searchParams.set("feed", "sip"); // all exchanges; the free plan serves it 15 min delayed
      if (pageToken) url.searchParams.set("page_token", pageToken);
      const res = await fetch(url, {
        headers: { "APCA-API-KEY-ID": this.keyId, "APCA-API-SECRET-KEY": this.secret },
        cache: "no-store",
        signal,
      });
      if (res.status === 429) this.limiter.block(Date.now());
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.warn(`[alpaca] bars ${timeframe} [${symbols.join(",")}]: HTTP ${res.status} ${body.slice(0, 200)}`);
        throw new Error(`Alpaca HTTP ${res.status}`);
      }
      const json = (await res.json()) as { next_page_token?: string | null };
      addBarsPage(raw, json);
      pageToken = json.next_page_token ?? null;
      if (!pageToken) break;
    }
    return finishSeries(raw, symbols, intraday);
  }

  private async acquire(started: number, signal?: AbortSignal): Promise<void> {
    for (;;) {
      if (signal?.aborted) throw new Error("Request aborted");
      const now = Date.now();
      const wait = this.limiter.waitFor(1, now);
      if (wait === 0) {
        this.limiter.take(1, now);
        return;
      }
      if (now + wait - started > MAX_WAIT_MS) throw new Error("Alpaca rate limit — try again shortly");
      await new Promise((r) => setTimeout(r, wait + 50));
    }
  }
}
