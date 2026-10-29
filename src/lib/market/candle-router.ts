import type { CandleOptions, CandleSource } from "./provider";
import type { Candle, RangeKey } from "./types";

/**
 * Sends each chart timeframe to the source best suited to it: `primary` for
 * the ranges it covers (Alpaca: whole portfolio in one call, 15 min delayed),
 * `fallback` for the rest (Twelve Data: live minute bars) — and to `fallback`
 * as well if `primary` fails, so an Alpaca outage degrades to the slower
 * free tier rather than to no chart, or has no bars for a symbol (mutual
 * funds' daily NAV history lives at Twelve Data, not Alpaca).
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
    let out: Record<string, Candle[]>;
    try {
      out = await this.primary.getCandles(symbols, range, opts);
    } catch (e) {
      if (opts?.signal?.aborted) throw e;
      console.warn(`[candles] ${this.primary.id} failed for ${range}, using ${this.fallback.id}: ${e instanceof Error ? e.message : e}`);
      return this.fallback.getCandles(symbols, range, opts);
    }
    // Symbols the primary doesn't carry (Alpaca has no mutual funds) — ask the
    // fallback for just those. Best effort: a miss stays empty, never an error.
    const empty = symbols.filter((s) => (out[s]?.length ?? 0) === 0);
    if (empty.length === 0 || opts?.signal?.aborted) return out;
    try {
      const more = await this.fallback.getCandles(empty, range, opts);
      for (const s of empty) if (more[s]?.length) out = { ...out, [s]: more[s] };
    } catch {
      // keep what the primary returned
    }
    return out;
  }

  candleDelayMinutes(range: RangeKey): number {
    const src = this.primaryServes(range) ? this.primary : this.fallback;
    return src.candleDelayMinutes?.(range) ?? 0;
  }
}
