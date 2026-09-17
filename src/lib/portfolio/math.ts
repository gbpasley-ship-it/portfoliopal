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

  const totalMV = positions.reduce((s, p) => s + p.marketValue, 0);
  for (const p of positions) p.weight = totalMV ? p.marketValue / totalMV : 0;
  positions.sort((a, b) => b.marketValue - a.marketValue);
  return positions;
}

export function summarize(positions: Position[]): PortfolioSummary {
  const marketValue = positions.reduce((s, p) => s + p.marketValue, 0);
  const costBasis = positions.reduce((s, p) => s + p.costBasis, 0);
  const dayChange = positions.reduce((s, p) => s + p.dayChange, 0);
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
  };
}

/**
 * Build a portfolio value series by summing shares × close across symbols at
 * each aligned time step. All candle arrays are expected to share one time grid
 * (same range config); we align by index and guard on the shortest array.
 */
export function portfolioSeries(
  sharesBySymbol: Record<string, number>,
  candlesBySymbol: Record<string, Candle[]>,
): SeriesPoint[] {
  const symbols = Object.keys(sharesBySymbol).filter(
    (s) => (candlesBySymbol[s]?.length ?? 0) > 0 && sharesBySymbol[s] !== 0,
  );
  if (symbols.length === 0) return [];
  const len = Math.min(...symbols.map((s) => candlesBySymbol[s].length));
  const points: SeriesPoint[] = [];
  for (let i = 0; i < len; i++) {
    let value = 0;
    for (const s of symbols) {
      value += candlesBySymbol[s][i].c * sharesBySymbol[s];
    }
    points.push({ t: candlesBySymbol[symbols[0]][i].t, value });
  }
  return points;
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
