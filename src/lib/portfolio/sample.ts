import { newId } from "./storage";
import type { Holding } from "./types";

/**
 * A sample tech-leaning book so a first-time visitor sees a populated,
 * Robinhood-style dashboard immediately. Entry prices are deliberately below
 * current demo levels so the example shows a mix of gains.
 */
export function sampleHoldings(): Holding[] {
  return [
    { id: newId(), symbol: "AAPL", shares: 25, entryPrice: 189.2, entryDate: "2025-01-15" },
    { id: newId(), symbol: "NVDA", shares: 60, entryPrice: 118.4, entryDate: "2025-02-03" },
    { id: newId(), symbol: "MSFT", shares: 12, entryPrice: 402.1, entryDate: "2024-11-20" },
    { id: newId(), symbol: "AMZN", shares: 18, entryPrice: 176.5, entryDate: "2025-03-10" },
    { id: newId(), symbol: "PLTR", shares: 90, entryPrice: 92.75, entryDate: "2025-01-28" },
    { id: newId(), symbol: "SPY", shares: 15, entryPrice: 540.0, entryDate: "2024-12-05" },
  ];
}
