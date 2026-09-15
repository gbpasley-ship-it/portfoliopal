/** Portfolio domain types. */

/** A single manually-entered lot. Multiple lots may share a symbol. */
export interface Holding {
  id: string;
  symbol: string;
  shares: number;
  /** cost per share at entry */
  entryPrice: number;
  /** ISO date string, e.g. "2025-01-15" */
  entryDate: string;
  note?: string;
}

/** Aggregated position for one symbol (all lots combined). */
export interface Position {
  symbol: string;
  name?: string;
  shares: number;
  /** total cost across lots */
  costBasis: number;
  avgCost: number;
  price: number;
  marketValue: number;
  unrealizedPL: number;
  unrealizedPLPct: number;
  /** total day change for the position ($) */
  dayChange: number;
  /** per-share fraction */
  dayChangePct: number;
  /** fraction of portfolio market value */
  weight: number;
}

export interface PortfolioSummary {
  marketValue: number;
  costBasis: number;
  unrealizedPL: number;
  unrealizedPLPct: number;
  dayChange: number;
  dayChangePct: number;
  positionsCount: number;
}

export interface SeriesPoint {
  t: number;
  value: number;
}

export interface WindowReturn {
  start: number;
  end: number;
  change: number;
  changePct: number;
}
