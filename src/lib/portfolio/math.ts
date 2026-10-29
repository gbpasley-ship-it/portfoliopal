import type { Candle, Quote } from "../market/types";
import type {
  Holding,
  PortfolioSummary,
  Position,
  SeriesPoint,
  WindowReturn,
} from "./types";

/**
 * Pure portfolio math. No IO, no globals — fully unit-tested. Getting these
 * numbers right (cost basis, market value, P&L, weighting, windowed returns) is
 * the core promise of the product, so this module stays deterministic and
 * side-effect free.
 */

export function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/** Combine lots by symbol and value them against live quotes. */
export function aggregatePositions(
  holdings: Holding[],
  quotes: Record<string, Quote>,
  names: Record<string, string> = {},
): Position[] {
  const bySymbol = new Map<string, { shares: number; cost: number }>();
  for (const h of holdings) {
    const sym = normalizeSymbol(h.symbol);
    const cur = bySymbol.get(sym) ?? { shares: 0, cost: 0 };
    cur.shares += h.shares;
    cur.cost += h.shares * h.entryPrice;
    bySymbol.set(sym, cur);
  }

  const positions: Position[] = [];
  for (const [symbol, { shares, cost }] of bySymbol) {
    const quote = quotes[symbol];
    // No usable quote → price is UNKNOWN (NaN), not zero. Treating a missing
    // price as $0 would render a real holding as "down 100%", which is wrong.
    const priced = quote != null && Number.isFinite(quote.price);
    const price = priced ? quote!.price : NaN;
    const marketValue = priced ? price * shares : NaN;
    const unrealizedPL = priced ? marketValue - cost : NaN;
    const dayChange = priced ? (quote!.dayChange ?? 0) * shares : NaN;
    positions.push({
      symbol,
      name: names[symbol],
      shares,
      costBasis: cost,
      avgCost: shares ? cost / shares : 0,
      price,
      marketValue,
      unrealizedPL,
      unrealizedPLPct: priced && cost ? unrealizedPL / cost : NaN,
      dayChange,
      dayChangePct: priced ? (quote!.dayChangePct ?? 0) : NaN,
      weight: 0,
    });
  }

  // Weights are shares of what can be valued: one holding with no price
  // (unknown ticker, crypto, a non-US listing) must not turn every weight into 0.
  const totalMV = positions.reduce((s, p) => (Number.isFinite(p.marketValue) ? s + p.marketValue : s), 0);
  for (const p of positions) p.weight = totalMV && Number.isFinite(p.marketValue) ? p.marketValue / totalMV : NaN;
  // Priced holdings first (largest value first), unpriced ones at the end.
  positions.sort((a, b) => (Number.isFinite(b.marketValue) ? b.marketValue : -Infinity) - (Number.isFinite(a.marketValue) ? a.marketValue : -Infinity));
  return positions;
}

/**
 * Totals over the holdings that have a price. Unpriced ones are listed in
 * `unpriced` (so the UI can say what's left out) instead of turning the whole
 * total into NaN; with nothing priced at all the totals are unknown (NaN).
 */
export function summarize(positions: Position[]): PortfolioSummary {
  const priced = positions.filter((p) => Number.isFinite(p.marketValue));
  const unpriced = positions.filter((p) => !Number.isFinite(p.marketValue)).map((p) => p.symbol);
  const none = positions.length > 0 && priced.length === 0;
  const sum = (f: (p: Position) => number) => (none ? NaN : priced.reduce((s, p) => s + f(p), 0));
  const marketValue = sum((p) => p.marketValue);
  const costBasis = sum((p) => p.costBasis);
  const dayChange = sum((p) => (Number.isFinite(p.dayChange) ? p.dayChange : 0));
  const unrealizedPL = marketValue - costBasis;
  const prevValue = marketValue - dayChange;
  return {
    marketValue,
    costBasis,
    unrealizedPL,
    unrealizedPLPct: costBasis ? unrealizedPL / costBasis : 0,
    dayChange,
    dayChangePct: prevValue ? dayChange / prevValue : 0,
    positionsCount: positions.length,
    unpriced,
  };
}

/**
 * Build a portfolio value series by summing shares × close across symbols at
 * each timestamp that EVERY symbol has a bar for. Matching on timestamps (not
 * array position) keeps holdings in step when their histories differ — a
 * recent IPO, a missing bar, or one series downloaded a few minutes later than
 * the rest.
 *
 * Every symbol with shares must have candles. If any is missing (not loaded
 * yet, or rate-limited), this returns [] rather than a series that silently
 * leaves part of the portfolio out — a chart of 7 of your 10 holdings would
 * show the wrong value and the wrong change.
 */
export function portfolioSeries(
  sharesBySymbol: Record<string, number>,
  candlesBySymbol: Record<string, Candle[]>,
  /**
   * Value held in things with no bars on this timeframe — cash ($1.00), and
   * mutual funds intraday (one price a day) — added at every point.
   */
  flatValue = 0,
): SeriesPoint[] {
  const symbols = Object.keys(sharesBySymbol).filter((s) => sharesBySymbol[s] !== 0);
  if (symbols.length === 0) return [];
  if (symbols.some((s) => (candlesBySymbol[s]?.length ?? 0) === 0)) return [];
  const closes = symbols.map((s) => new Map(candlesBySymbol[s].map((c) => [c.t, c.c])));
  const points: SeriesPoint[] = [];
  for (const { t } of candlesBySymbol[symbols[0]]) {
    let value = Number.isFinite(flatValue) ? flatValue : 0;
    let complete = true;
    for (let k = 0; k < symbols.length; k++) {
      const close = closes[k].get(t);
      if (close === undefined) {
        complete = false;
        break;
      }
      value += close * sharesBySymbol[symbols[k]];
    }
    if (complete) points.push({ t, value });
  }
  return points.sort((a, b) => a.t - b.t);
}

/** Symbols that still need candles before the portfolio chart can be drawn. */
export function missingCandleSymbols(
  sharesBySymbol: Record<string, number>,
  candlesBySymbol: Record<string, Candle[]>,
): string[] {
  return Object.keys(sharesBySymbol).filter(
    (s) => sharesBySymbol[s] !== 0 && (candlesBySymbol[s]?.length ?? 0) === 0,
  );
}

export function windowReturn(series: SeriesPoint[]): WindowReturn {
  if (series.length === 0) return { start: 0, end: 0, change: 0, changePct: 0 };
  const start = series[0].value;
  const end = series[series.length - 1].value;
  const change = end - start;
  return { start, end, change, changePct: start ? change / start : 0 };
}

/** Map of symbol -> total shares held (used to build the value series). */
export function sharesBySymbol(holdings: Holding[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of holdings) {
    const sym = normalizeSymbol(h.symbol);
    out[sym] = (out[sym] ?? 0) + h.shares;
  }
  return out;
}

export function uniqueSymbols(holdings: Holding[]): string[] {
  return Array.from(new Set(holdings.map((h) => normalizeSymbol(h.symbol))));
}
