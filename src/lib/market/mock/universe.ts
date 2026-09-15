import { hashStr } from "./random";
import type { SymbolInfo } from "../types";

/**
 * A small universe of well-known tickers with realistic-ish base prices so the
 * demo feels familiar. Unknown symbols fall back to a deterministic base price
 * derived from the symbol hash. Base price is treated as roughly "today's"
 * level by the price model.
 */
interface UniverseEntry extends SymbolInfo {
  base: number;
}

export const UNIVERSE: Record<string, UniverseEntry> = {
  AAPL: { symbol: "AAPL", name: "Apple Inc.", sector: "Technology", base: 232 },
  MSFT: { symbol: "MSFT", name: "Microsoft Corporation", sector: "Technology", base: 438 },
  NVDA: { symbol: "NVDA", name: "NVIDIA Corporation", sector: "Semiconductors", base: 178 },
  AMZN: { symbol: "AMZN", name: "Amazon.com, Inc.", sector: "Consumer Discretionary", base: 205 },
  GOOGL: { symbol: "GOOGL", name: "Alphabet Inc.", sector: "Communication Services", base: 196 },
  META: { symbol: "META", name: "Meta Platforms, Inc.", sector: "Communication Services", base: 612 },
  TSLA: { symbol: "TSLA", name: "Tesla, Inc.", sector: "Consumer Discretionary", base: 342 },
  AMD: { symbol: "AMD", name: "Advanced Micro Devices, Inc.", sector: "Semiconductors", base: 158 },
  AVGO: { symbol: "AVGO", name: "Broadcom Inc.", sector: "Semiconductors", base: 168 },
  NFLX: { symbol: "NFLX", name: "Netflix, Inc.", sector: "Communication Services", base: 745 },
  CRM: { symbol: "CRM", name: "Salesforce, Inc.", sector: "Technology", base: 335 },
  ORCL: { symbol: "ORCL", name: "Oracle Corporation", sector: "Technology", base: 178 },
  JPM: { symbol: "JPM", name: "JPMorgan Chase & Co.", sector: "Financials", base: 248 },
  V: { symbol: "V", name: "Visa Inc.", sector: "Financials", base: 312 },
  MA: { symbol: "MA", name: "Mastercard Incorporated", sector: "Financials", base: 528 },
  BRK_B: { symbol: "BRK.B", name: "Berkshire Hathaway Inc.", sector: "Financials", base: 468 },
  UNH: { symbol: "UNH", name: "UnitedHealth Group Inc.", sector: "Healthcare", base: 585 },
  LLY: { symbol: "LLY", name: "Eli Lilly and Company", sector: "Healthcare", base: 792 },
  JNJ: { symbol: "JNJ", name: "Johnson & Johnson", sector: "Healthcare", base: 162 },
  XOM: { symbol: "XOM", name: "Exxon Mobil Corporation", sector: "Energy", base: 118 },
  WMT: { symbol: "WMT", name: "Walmart Inc.", sector: "Consumer Staples", base: 98 },
  COST: { symbol: "COST", name: "Costco Wholesale Corporation", sector: "Consumer Staples", base: 905 },
  DIS: { symbol: "DIS", name: "The Walt Disney Company", sector: "Communication Services", base: 112 },
  KO: { symbol: "KO", name: "The Coca-Cola Company", sector: "Consumer Staples", base: 70 },
  PLTR: { symbol: "PLTR", name: "Palantir Technologies Inc.", sector: "Technology", base: 158 },
  SPY: { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", sector: "ETF", base: 572 },
  QQQ: { symbol: "QQQ", name: "Invesco QQQ Trust", sector: "ETF", base: 502 },
  VTI: { symbol: "VTI", name: "Vanguard Total Stock Market ETF", sector: "ETF", base: 292 },
};

function normalize(symbol: string): string {
  return symbol.trim().toUpperCase().replace(/\./g, "_");
}

export function getSymbolInfo(symbol: string): SymbolInfo {
  const key = normalize(symbol);
  const entry = UNIVERSE[key];
  if (entry) return { symbol: entry.symbol, name: entry.name, sector: entry.sector };
  return { symbol: symbol.trim().toUpperCase(), name: symbol.trim().toUpperCase(), sector: "Other" };
}

/** Base ("current") price level for the price model. Deterministic for any symbol. */
export function getBasePrice(symbol: string): number {
  const key = normalize(symbol);
  const entry = UNIVERSE[key];
  if (entry) return entry.base;
  // Fallback: deterministic $15–$500 based on the symbol hash.
  const h = hashStr(key);
  return 15 + (h % 48500) / 100;
}

export function searchUniverse(query: string, limit = 8): SymbolInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const entries = Object.values(UNIVERSE);
  const matches = entries.filter(
    (e) => e.symbol.toLowerCase().includes(q) || e.name.toLowerCase().includes(q),
  );
  // Prefer symbol-prefix matches first.
  matches.sort((a, b) => {
    const ap = a.symbol.toLowerCase().startsWith(q) ? 0 : 1;
    const bp = b.symbol.toLowerCase().startsWith(q) ? 0 : 1;
    return ap - bp || a.symbol.localeCompare(b.symbol);
  });
  return matches.slice(0, limit).map((e) => ({
    symbol: e.symbol,
    name: e.name,
    sector: e.sector,
  }));
}
