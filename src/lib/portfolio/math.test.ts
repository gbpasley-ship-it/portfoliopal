import { describe, expect, it } from "vitest";
import {
  aggregatePositions,
  missingCandleSymbols,
  portfolioSeries,
  sharesBySymbol,
  summarize,
  uniqueSymbols,
  windowReturn,
} from "./math";
import type { Holding } from "./types";
import type { Candle, Quote } from "../market/types";

function quote(symbol: string, price: number, previousClose: number): Quote {
  const dayChange = price - previousClose;
  return {
    symbol,
    price,
    previousClose,
    dayChange,
    dayChangePct: previousClose ? dayChange / previousClose : 0,
    currency: "USD",
    time: 0,
  };
}

function candle(t: number, c: number): Candle {
  return { t, o: c, h: c, l: c, c, v: 0 };
}

describe("aggregatePositions", () => {
  const holdings: Holding[] = [
    { id: "1", symbol: "AAPL", shares: 10, entryPrice: 100, entryDate: "2025-01-01" },
    { id: "2", symbol: "aapl", shares: 10, entryPrice: 120, entryDate: "2025-02-01" },
    { id: "3", symbol: "MSFT", shares: 5, entryPrice: 400, entryDate: "2025-01-01" },
  ];
  const quotes = {
    AAPL: quote("AAPL", 130, 125),
    MSFT: quote("MSFT", 420, 424),
  };

  it("combines lots by symbol (case-insensitive) and averages cost", () => {
    const positions = aggregatePositions(holdings, quotes);
    const aapl = positions.find((p) => p.symbol === "AAPL")!;
    expect(aapl.shares).toBe(20);
    expect(aapl.costBasis).toBe(2200);
    expect(aapl.avgCost).toBe(110);
  });

  it("computes market value and unrealized P&L", () => {
    const positions = aggregatePositions(holdings, quotes);
    const aapl = positions.find((p) => p.symbol === "AAPL")!;
    expect(aapl.marketValue).toBe(2600); // 20 * 130
    expect(aapl.unrealizedPL).toBe(400); // 2600 - 2200
    expect(aapl.unrealizedPLPct).toBeCloseTo(400 / 2200, 10);
  });

  it("computes per-position day change from the quote", () => {
    const positions = aggregatePositions(holdings, quotes);
    const aapl = positions.find((p) => p.symbol === "AAPL")!;
    expect(aapl.dayChange).toBeCloseTo(20 * 5, 10); // 20 shares * $5
    const msft = positions.find((p) => p.symbol === "MSFT")!;
    expect(msft.dayChange).toBeCloseTo(5 * -4, 10);
  });

  it("assigns weights that sum to 1", () => {
    const positions = aggregatePositions(holdings, quotes);
    const total = positions.reduce((s, p) => s + p.weight, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it("marks a missing quote as unknown (NaN), not a $0 / -100% loss", () => {
    const positions = aggregatePositions(holdings, { AAPL: quotes.AAPL });
    const msft = positions.find((p) => p.symbol === "MSFT")!;
    expect(Number.isNaN(msft.price)).toBe(true);
    expect(Number.isNaN(msft.marketValue)).toBe(true);
    expect(Number.isNaN(msft.unrealizedPL)).toBe(true);
    expect(Number.isNaN(msft.unrealizedPLPct)).toBe(true);
    // the priced holding is still computed normally
    const aapl = positions.find((p) => p.symbol === "AAPL")!;
    expect(aapl.marketValue).toBe(2600);
  });
});

describe("summarize", () => {
  it("sums market value, cost basis and day change", () => {
    const holdings: Holding[] = [
      { id: "1", symbol: "AAPL", shares: 10, entryPrice: 100, entryDate: "2025-01-01" },
      { id: "2", symbol: "MSFT", shares: 5, entryPrice: 400, entryDate: "2025-01-01" },
    ];
    const quotes = { AAPL: quote("AAPL", 130, 125), MSFT: quote("MSFT", 420, 424) };
    const summary = summarize(aggregatePositions(holdings, quotes));
    expect(summary.marketValue).toBe(10 * 130 + 5 * 420); // 3400
    expect(summary.costBasis).toBe(1000 + 2000); // 3000
    expect(summary.unrealizedPL).toBe(400);
    expect(summary.dayChange).toBeCloseTo(10 * 5 + 5 * -4, 10); // 30
    expect(summary.positionsCount).toBe(2);
    expect(summary.unpriced).toEqual([]);
  });

  it("totals and weights cover priced holdings; an unpriced one is listed, not a NaN total", () => {
    const holdings: Holding[] = [
      { id: "1", symbol: "AAPL", shares: 10, entryPrice: 100, entryDate: "2025-01-01" },
      { id: "2", symbol: "MSFT", shares: 10, entryPrice: 100, entryDate: "2025-01-01" },
      { id: "3", symbol: "SHOP.TO", shares: 5, entryPrice: 90, entryDate: "2025-01-01" },
    ];
    const positions = aggregatePositions(holdings, { AAPL: quote("AAPL", 150, 150), MSFT: quote("MSFT", 50, 50) });
    expect(positions.map((p) => [p.symbol, p.weight])).toEqual([
      ["AAPL", 0.75],
      ["MSFT", 0.25],
      ["SHOP.TO", NaN],
    ]);
    const s = summarize(positions);
    expect(s.marketValue).toBe(2000);
    expect(s.costBasis).toBe(2000); // SHOP.TO's cost isn't counted against priced value
    expect(s.unpriced).toEqual(["SHOP.TO"]);
  });

  it("is unknown (NaN), not $0, when nothing has a price yet", () => {
    const s = summarize(aggregatePositions([{ id: "1", symbol: "AAPL", shares: 1, entryPrice: 1, entryDate: "2025-01-01" }], {}));
    expect(s.marketValue).toBeNaN();
  });
});

describe("portfolioSeries", () => {
  it("adds a flat amount (cash, intraday mutual funds) at every point", () => {
    const series = portfolioSeries({ AAPL: 2 }, { AAPL: [candle(1, 100), candle(2, 110)] }, 500);
    expect(series.map((p) => p.value)).toEqual([700, 720]);
  });

  it("sums shares * close across symbols at each step", () => {
    const shares = { AAPL: 2, MSFT: 1 };
    const candles = {
      AAPL: [candle(1, 100), candle(2, 110)],
      MSFT: [candle(1, 400), candle(2, 420)],
    };
    const series = portfolioSeries(shares, candles);
    expect(series).toHaveLength(2);
    expect(series[0].value).toBe(2 * 100 + 1 * 400); // 600
    expect(series[1].value).toBe(2 * 110 + 1 * 420); // 640
  });

  it("aligns on the shortest series, from the newest bar", () => {
    const shares = { A: 1, B: 1 };
    // B only has the latest bar (e.g. a recent IPO): it must pair with A's
    // latest close (12), not A's oldest (10).
    const candles = { A: [candle(1, 10), candle(2, 12)], B: [candle(2, 5)] };
    const series = portfolioSeries(shares, candles);
    expect(series).toHaveLength(1);
    expect(series[0].value).toBe(17);
    expect(series[0].t).toBe(candle(2, 0).t);
  });

  it("matches bars by timestamp when one series has an extra newer bar", () => {
    // B was downloaded later and has a bar at t=3 that A doesn't: the chart
    // must stop at t=2 rather than pair A@2 with B@3.
    const shares = { A: 1, B: 1 };
    const candles = {
      A: [candle(1, 10), candle(2, 12)],
      B: [candle(1, 5), candle(2, 6), candle(3, 99)],
    };
    expect(portfolioSeries(shares, candles)).toEqual([
      { t: 1, value: 15 },
      { t: 2, value: 18 },
    ]);
  });

  it("ignores symbols with zero shares", () => {
    const series = portfolioSeries({ A: 0, B: 1 }, { A: [candle(1, 10)], B: [candle(1, 5)] });
    expect(series[0].value).toBe(5);
  });

  it("returns nothing rather than a partial portfolio when a holding has no candles", () => {
    const shares = { A: 1, B: 1 };
    expect(portfolioSeries(shares, { A: [candle(1, 10)], B: [] })).toEqual([]);
    expect(portfolioSeries(shares, { A: [candle(1, 10)] })).toEqual([]);
    expect(missingCandleSymbols(shares, { A: [candle(1, 10)] })).toEqual(["B"]);
    expect(missingCandleSymbols(shares, { A: [candle(1, 10)], B: [candle(1, 5)] })).toEqual([]);
  });
});

describe("windowReturn", () => {
  it("computes change and percentage from first to last point", () => {
    const r = windowReturn([
      { t: 1, value: 100 },
      { t: 2, value: 90 },
      { t: 3, value: 110 },
    ]);
    expect(r.start).toBe(100);
    expect(r.end).toBe(110);
    expect(r.change).toBe(10);
    expect(r.changePct).toBeCloseTo(0.1, 10);
  });

  it("is safe on empty input", () => {
    expect(windowReturn([])).toEqual({ start: 0, end: 0, change: 0, changePct: 0 });
  });
});

describe("helpers", () => {
  const holdings: Holding[] = [
    { id: "1", symbol: "AAPL", shares: 10, entryPrice: 100, entryDate: "2025-01-01" },
    { id: "2", symbol: "aapl", shares: 5, entryPrice: 120, entryDate: "2025-02-01" },
    { id: "3", symbol: "MSFT", shares: 5, entryPrice: 400, entryDate: "2025-01-01" },
  ];
  it("sharesBySymbol totals shares per normalized symbol", () => {
    expect(sharesBySymbol(holdings)).toEqual({ AAPL: 15, MSFT: 5 });
  });
  it("uniqueSymbols returns normalized distinct symbols", () => {
    expect(uniqueSymbols(holdings).sort()).toEqual(["AAPL", "MSFT"]);
  });
});

describe("portfolioSeries with the demo provider", () => {
  it("lines up every demo holding on the same time grid", async () => {
    const { MockProvider } = await import("../market/mock/mock-provider");
    const candles = await new MockProvider().getCandles(["AAPL", "NVDA", "MSFT"], "1W");
    const series = portfolioSeries({ AAPL: 1, NVDA: 2, MSFT: 3 }, candles);
    expect(series.length).toBe(candles.AAPL.length);
    expect(series.length).toBeGreaterThan(10);
  });
});
