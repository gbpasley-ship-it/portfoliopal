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

/**
 * A stock/ETF trade — the source of truth since the ledger. Open lots
 * (Holding[]) are derived from these (FIFO) by lib/portfolio/ledger.ts.
 */
export interface StockTrade {
  id: string;
  kind: "stock";
  symbol: string;
  side: "buy" | "sell";
  /** always positive */
  shares: number;
  /** price per share */
  price: number;
  /** commissions/fees for the whole trade (buy: added to cost; sell: taken from proceeds) */
  fees?: number;
  /** "YYYY-MM-DD" */
  date: string;
  note?: string;
}

export type Trade = StockTrade;

/** One closed slice of a lot: what was bought, what it sold for. */
export interface RealizedLot {
  symbol: string;
  shares: number;
  buyDate: string;
  sellDate: string;
  /** cost basis of these shares (incl. buy fees) */
  cost: number;
  /** sale proceeds of these shares (net of sell fees) */
  proceeds: number;
  gain: number;
  /** held more than one year (US long-term) */
  longTerm: boolean;
  /** id of the sell trade that closed it */
  sellTradeId: string;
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
