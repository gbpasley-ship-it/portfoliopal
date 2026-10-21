import { describe, expect, it } from "vitest";
import { computeLedger, holdingsToTrades, sharesHeldOn, sortTrades, summarizeRealized } from "./ledger";
import type { StockTrade } from "./types";

let n = 0;
const t = (side: "buy" | "sell", symbol: string, shares: number, price: number, date: string, fees?: number): StockTrade => ({
  id: `t${++n}`,
  kind: "stock",
  symbol,
  side,
  shares,
  price,
  date,
  ...(fees !== undefined ? { fees } : {}),
});

describe("computeLedger — open lots", () => {
  it("buys become lots with fees in the cost basis", () => {
    const { lots, realized, issues } = computeLedger([t("buy", "aapl", 10, 100, "2025-01-02", 5)]);
    expect(lots).toEqual([{ id: expect.any(String), symbol: "AAPL", shares: 10, entryPrice: 100.5, entryDate: "2025-01-02" }]);
    expect(realized).toEqual([]);
    expect(issues).toEqual([]);
  });

  it("sells consume the OLDEST lot first (FIFO) and leave the rest at its own cost", () => {
    const { lots, realized } = computeLedger([
      t("buy", "NVDA", 10, 100, "2025-01-02"),
      t("buy", "NVDA", 10, 150, "2025-03-01"),
      t("sell", "NVDA", 15, 200, "2025-06-01"),
    ]);
    // 10 @100 fully closed, 5 of the @150 lot closed, 5 @150 remain
    expect(lots.map((l) => [l.shares, l.entryPrice, l.entryDate])).toEqual([[5, 150, "2025-03-01"]]);
    expect(realized.map((r) => [r.shares, r.cost, r.proceeds, r.gain])).toEqual([
      [10, 1000, 2000, 1000],
      [5, 750, 1000, 250],
    ]);
  });

  it("allocates sell fees pro-rata across the lots a sell touches", () => {
    const { realized } = computeLedger([
      t("buy", "X", 3, 10, "2025-01-02"),
      t("buy", "X", 1, 10, "2025-01-03"),
      t("sell", "X", 4, 20, "2025-02-01", 8), // $2 fee per share
    ]);
    expect(realized.map((r) => r.proceeds)).toEqual([60 - 6, 20 - 2]);
    expect(summarizeRealized(realized).total).toBe(80 - 8 - 40);
  });

  it("keeps a partly sold lot's per-share cost unchanged", () => {
    const { lots } = computeLedger([t("buy", "X", 3, 10, "2025-01-02", 3), t("sell", "X", 1, 50, "2025-02-01")]);
    expect(lots[0]).toMatchObject({ shares: 2, entryPrice: 11 }); // (30+3)/3
  });

  it("processes by date, not entry order; same-day trades keep entry order", () => {
    const { lots, issues } = computeLedger([
      t("sell", "X", 5, 20, "2025-02-01"),
      t("buy", "X", 5, 10, "2025-01-02"), // entered later, happened earlier
      t("buy", "Y", 1, 10, "2025-03-01"),
      t("sell", "Y", 1, 12, "2025-03-01"), // same day: buy entered first → valid
    ]);
    expect(issues).toEqual([]);
    expect(lots).toEqual([]);
    expect(sortTrades([{ date: "2025-01-02", k: 1 }, { date: "2025-01-01", k: 2 }, { date: "2025-01-02", k: 3 }]).map((x) => x.k)).toEqual([2, 1, 3]);
  });

  it("flags selling more than you hold and closes only what's there", () => {
    const { lots, realized, issues } = computeLedger([t("buy", "X", 2, 10, "2025-01-02"), t("sell", "X", 5, 20, "2025-02-01")]);
    expect(lots).toEqual([]);
    expect(realized.reduce((s, r) => s + r.shares, 0)).toBe(2);
    expect(issues).toEqual([{ tradeId: expect.any(String), message: "Sells 5 X but only 2 are held on 2025-02-01." }]);
  });

  it("rejects nonsense trades without breaking the rest", () => {
    const { lots, issues } = computeLedger([t("buy", "X", 0, 10, "2025-01-02"), t("buy", "X", 1, -5, "2025-01-02"), t("buy", "X", 1, 10, "2025-01-02")]);
    expect(issues).toHaveLength(2);
    expect(lots).toHaveLength(1);
  });

  it("handles fractional shares without float dust", () => {
    const { lots } = computeLedger([t("buy", "X", 0.1, 10, "2025-01-02"), t("buy", "X", 0.2, 10, "2025-01-03"), t("sell", "X", 0.3, 12, "2025-02-01")]);
    expect(lots).toEqual([]);
  });
});

describe("short- vs long-term", () => {
  it("is long-term only when held MORE than one year", () => {
    const run = (sellDate: string) => computeLedger([t("buy", "X", 1, 10, "2024-03-15"), t("sell", "X", 1, 20, sellDate)]).realized[0].longTerm;
    expect(run("2025-03-15")).toBe(false); // exactly one year
    expect(run("2025-03-16")).toBe(true);
  });

  it("splits realized totals by term and filters by year/symbol", () => {
    const { realized } = computeLedger([
      t("buy", "A", 1, 10, "2023-01-02"),
      t("buy", "B", 1, 10, "2025-01-02"),
      t("sell", "A", 1, 30, "2025-02-01"), // long, +20
      t("sell", "B", 1, 5, "2025-02-01"), // short, −5
      t("buy", "A", 1, 10, "2025-03-01"),
      t("sell", "A", 1, 11, "2026-01-05"), // short, +1, next year
    ]);
    expect(summarizeRealized(realized)).toEqual({ total: 16, shortTerm: -4, longTerm: 20, count: 3 });
    expect(summarizeRealized(realized, { year: 2025 })).toEqual({ total: 15, shortTerm: -5, longTerm: 20, count: 2 });
    expect(summarizeRealized(realized, { symbol: "a" }).total).toBe(21);
  });
});

describe("migration + helpers", () => {
  it("turns existing holdings into buy trades that reproduce the same lots", () => {
    const holdings = [
      { id: "h1", symbol: "AAPL", shares: 25, entryPrice: 189.2, entryDate: "2025-01-15" },
      { id: "h2", symbol: "aapl", shares: 5, entryPrice: 200, entryDate: "2025-02-15", note: "add" },
    ];
    const trades = holdingsToTrades(holdings);
    expect(trades[0]).toEqual({ id: "h1", kind: "stock", symbol: "AAPL", side: "buy", shares: 25, price: 189.2, date: "2025-01-15" });
    expect(computeLedger(trades).lots).toEqual(holdings.map((h) => ({ ...h, symbol: "AAPL" })));
  });

  it("knows how many shares were held on a date", () => {
    const trades = [t("buy", "X", 10, 1, "2025-01-02"), t("sell", "X", 4, 1, "2025-03-01"), t("buy", "X", 1, 1, "2025-05-01")];
    expect(sharesHeldOn(trades, "x", "2025-02-01")).toBe(10);
    expect(sharesHeldOn(trades, "X", "2025-03-01")).toBe(6);
    expect(sharesHeldOn(trades, "X", "2025-12-31")).toBe(7);
    expect(sharesHeldOn(trades, "X", "2024-12-31")).toBe(0);
  });
});
