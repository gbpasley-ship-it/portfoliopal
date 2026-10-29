import type { MarketDataProvider } from "./provider";

/**
 * A live read of the broad market for the assistant: major indexes and the
 * S&P sectors, via the ETFs that track them (the same quote feed as the
 * user's holdings). Lets "why is the market down today?" start from the real
 * numbers instead of "I don't have live data".
 */
export interface MarketSnapshot {
  /** ms epoch of the newest quote in the snapshot */
  asOf: number;
  indexes: SnapshotRow[];
  sectors: SnapshotRow[];
}

export interface SnapshotRow {
  label: string;
  symbol: string;
  price: number;
  /** fraction, e.g. -0.012 = −1.2% today */
  changePct: number;
}

export const SNAPSHOT_INDEXES: [string, string][] = [
  ["SPY", "S&P 500"],
  ["QQQ", "Nasdaq-100"],
  ["DIA", "Dow Jones Industrial Average"],
  ["IWM", "Russell 2000 (small caps)"],
];

export const SNAPSHOT_SECTORS: [string, string][] = [
  ["XLK", "Technology"],
  ["XLC", "Communication services"],
  ["XLY", "Consumer discretionary"],
  ["XLP", "Consumer staples"],
  ["XLF", "Financials"],
  ["XLV", "Health care"],
  ["XLI", "Industrials"],
  ["XLE", "Energy"],
  ["XLB", "Materials"],
  ["XLU", "Utilities"],
  ["XLRE", "Real estate"],
];

/** Snapshot from the provider, or null when there's nothing usable (or it took too long). */
export async function getMarketSnapshot(provider: MarketDataProvider, timeoutMs = 3000): Promise<MarketSnapshot | null> {
  const symbols = [...SNAPSHOT_INDEXES, ...SNAPSHOT_SECTORS].map(([s]) => s);
  const quotes = await Promise.race([
    provider.getQuotes(symbols).catch(() => null),
    new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
  ]);
  if (!quotes) return null;
  let asOf = 0;
  const rows = (list: [string, string][]) =>
    list.flatMap(([symbol, label]) => {
      const q = quotes[symbol];
      if (!q || !Number.isFinite(q.price) || !Number.isFinite(q.dayChangePct)) return [];
      asOf = Math.max(asOf, q.time);
      return [{ label, symbol, price: q.price, changePct: q.dayChangePct }];
    });
  const indexes = rows(SNAPSHOT_INDEXES);
  const sectors = rows(SNAPSHOT_SECTORS);
  return indexes.length ? { asOf, indexes, sectors } : null;
}
