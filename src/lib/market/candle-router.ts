import type { CandleOptions, CandleSource } from "./provider";
import type { Candle, RangeKey } from "./types";

/**
 * Sends each chart timeframe to the source best suited to it: `primary` for
 * the ranges it covers (Alpaca: whole portfolio in one call, 15 min delayed),
 * `fallback` for the rest (Twelve Data: live minute bars) — and to `fallback`
 * as well if `primary` fails, so an Alpaca outage degrades to the slower
 * free tier rather than to no chart.
 */
export class CandleRouter implements CandleSource {
  readonly id: string;

  constructor(
    private readonly primary: CandleSource,
    private readonly fallback: CandleSource,
    private readonly primaryServes: (range: RangeKey) => boolean,
  ) {
    this.id = `${primary.id}/${fallback.id}`;
  }

  async getCandles(symbols: string[], range: RangeKey, opts?: CandleOptions): Promise<Record<string, Candle[]>> {
    if (!this.primaryServes(range)) return this.fallback.getCandles(symbols, range, opts);
    try {
      return await this.primary.getCandles(symbols, range, opts);
    } catch (e) {
      if (opts?.signal?.aborted) throw e;
      console.warn(`[candles] ${this.primary.id} failed for ${range}, using ${this.fallback.id}: ${e instanceof Error ? e.message : e}`);
      return this.fallback.getCandles(symbols, range, opts);
    }
  }

  candleDelayMinutes(range: RangeKey): number {
    const src = this.primaryServes(range) ? this.primary : this.fallback;
    return src.candleDelayMinutes?.(range) ?? 0;
  }
}
