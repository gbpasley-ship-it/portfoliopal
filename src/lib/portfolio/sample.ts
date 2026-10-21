import { newId } from "./storage";
import type { StockTrade } from "./types";

const buy = (symbol: string, shares: number, price: number, date: string): StockTrade => ({
  id: newId(),
  kind: "stock",
  symbol,
  side: "buy",
  shares,
  price,
  date,
});
const sell = (symbol: string, shares: number, price: number, date: string): StockTrade => ({
  ...buy(symbol, shares, price, date),
  side: "sell",
});

/**
 * A sample tech-leaning book so a first-time visitor sees a populated,
 * Robinhood-style dashboard immediately. Includes a couple of sells so the
 * realized-gains view has something to show. Open positions are unchanged
 * from the original sample (e.g. 60 NVDA, 25 AAPL).
 */
export function sampleTrades(): StockTrade[] {
  return [
    buy("MSFT", 12, 402.1, "2024-11-20"),
    buy("SPY", 15, 540.0, "2024-12-05"),
    buy("AAPL", 25, 189.2, "2025-01-15"),
    buy("PLTR", 90, 92.75, "2025-01-28"),
    buy("NVDA", 80, 118.4, "2025-02-03"),
    buy("TSLA", 10, 240.0, "2025-02-10"),
    buy("AMZN", 18, 176.5, "2025-03-10"),
    sell("TSLA", 10, 310.0, "2025-06-20"),
    sell("NVDA", 20, 172.5, "2025-08-14"),
  ];
}
