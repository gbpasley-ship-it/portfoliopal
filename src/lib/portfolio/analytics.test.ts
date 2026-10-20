import { describe, expect, it } from "vitest";
import type { Candle } from "../market/types";
import {
  alignCloses,
  analyzePortfolio,
  beta,
  correlation,
  dailyReturns,
  diversification,
  maxDrawdown,
  riskStats,
  stdev,
} from "./analytics";

const DAY = 86_400_000;
const bars = (closes: number[], start = 0): Candle[] =>
  closes.map((c, i) => ({ t: start + i * DAY, o: c, h: c, l: c, c, v: 0 }));

describe("basic statistics", () => {
  it("computes sample stdev, returns, correlation", () => {
    expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
    const r = dailyReturns([100, 110, 99]);
    expect(r[0]).toBeCloseTo(0.1, 12);
    expect(r[1]).toBeCloseTo(99 / 110 - 1, 12);
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1);
  });

  it("beta is the slope against the benchmark", () => {
    const bench = [0.01, -0.02, 0.015, 0.005, -0.01];
    expect(beta(bench.map((x) => 2 * x), bench)).toBeCloseTo(2);
    expect(beta(bench.map((x) => 0.5 * x + 0.001), bench)).toBeCloseTo(0.5);
  });

  it("finds the worst peak-to-trough fall", () => {
    expect(maxDrawdown([100, 120, 90, 130, 117])).toBeCloseTo(90 / 120 - 1); // −25%
    expect(maxDrawdown([100, 101, 102])).toBe(0);
  });

  it("aligns symbols on shared dates only", () => {
    const a = bars([1, 2, 3, 4]);
    const b = bars([10, 20, 30], DAY); // starts a day later
    expect(alignCloses({ A: a, B: b }, ["A", "B"])).toEqual({ A: [2, 3, 4], B: [10, 20, 30] });
  });
});

describe("riskStats", () => {
  it("needs enough history", () => {
    expect(riskStats([100, 101, 102])).toBeNull();
  });

  it("annualizes a steady 252-day doubling to ~100% with tiny volatility", () => {
    const g = 2 ** (1 / 252);
    const values = Array.from({ length: 253 }, (_, i) => 100 * g ** i);
    const s = riskStats(values, 0)!;
    expect(s.annualReturn).toBeCloseTo(1, 6);
    expect(s.volatility).toBeLessThan(1e-9);
    expect(s.maxDrawdown).toBe(0);
    expect(s.days).toBe(252);
  });

  it("matches the textbook Sharpe formula", () => {
    // alternating +2% / −1% days
    const values = [100];
    for (let i = 0; i < 252; i++) values.push(values[i] * (i % 2 ? 0.99 : 1.02));
    const r = dailyReturns(values);
    const rf = 0.04;
    const expected = ((r.reduce((s, x) => s + x, 0) / r.length - rf / 252) / stdev(r)) * Math.sqrt(252);
    expect(riskStats(values, rf)!.sharpe).toBeCloseTo(expected, 10);
    expect(riskStats(values, rf)!.sortino).toBeGreaterThan(riskStats(values, rf)!.sharpe);
  });
});

describe("diversification", () => {
  it("scores a single stock as concentrated (0)", () => {
    const d = diversification([{ symbol: "NVDA", weight: 1, sector: "Semiconductors" }], () => NaN);
    expect(d.score).toBe(0);
    expect(d.label).toBe("Concentrated");
    expect(d.effectivePositions).toBe(1);
  });

  it("gives a broad index fund look-through credit", () => {
    const d = diversification([{ symbol: "VOO", weight: 1 }]);
    expect(d.effectivePositions).toBe(25);
    expect(d.effectiveSectors).toBeCloseTo(10);
    expect(d.score).toBe(100);
  });

  it("rewards spreading across positions, sectors and low correlation", () => {
    const sectors = ["Tech", "Health", "Energy", "Banks", "Retail", "Utilities"];
    // 18 equal positions, exactly 3 per sector → 18 effective positions, 6 effective sectors
    const spread = Array.from({ length: 18 }, (_, i) => ({ symbol: `S${i}`, weight: 1 / 18, sector: sectors[i % 6] }));
    const lowCorr = diversification(spread, () => 0.2);
    const highCorr = diversification(spread, () => 0.9);
    expect(lowCorr.effectivePositions).toBeCloseTo(18);
    expect(lowCorr.effectiveSectors).toBeCloseTo(6);
    expect(lowCorr.components.positions).toBeCloseTo(1);
    expect(lowCorr.components.sectors).toBeCloseTo(1);
    expect(lowCorr.score).toBe(Math.round(100 * (0.35 + 0.3 + 0.35 * 0.8)));
    expect(highCorr.score).toBeLessThan(lowCorr.score);
  });

  it("re-weights when there's no price history", () => {
    const d = diversification([
      { symbol: "A", weight: 0.5, sector: "Tech" },
      { symbol: "B", weight: 0.5, sector: "Health" },
    ]);
    expect(d.components.correlation).toBeNull();
    // positions: (2−1)/14, sectors: (2−1)/5
    expect(d.score).toBe(Math.round((100 * (0.35 * (1 / 14) + 0.3 * (1 / 5))) / 0.65));
  });

  it("reports sector weights and the largest position", () => {
    const d = diversification([
      { symbol: "NVDA", weight: 3, sector: "Semiconductors" },
      { symbol: "AMD", weight: 1, sector: "Semiconductors" },
      { symbol: "JNJ", weight: 1, sector: "Health" },
    ]);
    expect(d.largest).toEqual({ symbol: "NVDA", weight: 0.6 });
    expect(d.sectorWeights).toEqual([
      { sector: "Semiconductors", weight: 0.8 },
      { sector: "Health", weight: 0.2 },
    ]);
  });
});

describe("analyzePortfolio", () => {
  // Deterministic pseudo-random daily moves.
  const walk = (seed: number, drift: number, n = 253) => {
    let x = seed;
    const out = [100];
    for (let i = 1; i < n; i++) {
      x = (x * 9301 + 49297) % 233280;
      out.push(out[i - 1] * (1 + drift + (x / 233280 - 0.5) * 0.04));
    }
    return out;
  };

  it("produces ratios, risk shares and a growth series once history is complete", () => {
    const spy = walk(7, 0.0004);
    const a = spy.map((v, i) => (i === 0 ? 100 : v * 1.0)); // A tracks the market exactly
    const b = walk(99, 0.0002);
    const res = analyzePortfolio({
      holdings: [
        { symbol: "A", weight: 0.5, sector: "Tech" },
        { symbol: "B", weight: 0.5, sector: "Health" },
      ],
      shares: { A: 1, B: 1 },
      candles: { A: bars(a), B: bars(b), SPY: bars(spy) },
    });
    expect(res.portfolio).not.toBeNull();
    expect(res.benchmark).not.toBeNull();
    expect(res.holdings.find((h) => h.symbol === "A")!.beta).toBeCloseTo(1, 6);
    expect(res.holdings.reduce((s, h) => s + h.riskShare, 0)).toBeCloseTo(1, 10);
    expect(res.growth[0]).toEqual({ t: 0, portfolio: 100, benchmark: 100 });
    expect(res.correlation.matrix[0][0]).toBe(1);
    expect(res.diversification.components.correlation).not.toBeNull();
  });

  it("holds back ratios (null) while any holding lacks history", () => {
    const res = analyzePortfolio({
      holdings: [
        { symbol: "A", weight: 0.5 },
        { symbol: "B", weight: 0.5 },
      ],
      shares: { A: 1, B: 1 },
      candles: { A: bars(walk(1, 0)), SPY: bars(walk(2, 0)) },
    });
    expect(res.portfolio).toBeNull();
    expect(res.growth).toEqual([]);
    expect(res.diversification.components.correlation).toBeNull();
  });
});

describe("periodsPerYearOf", () => {
  it("measures ~252 for daily trading bars and ~52 for weekly", async () => {
    const { periodsPerYearOf } = await import("./analytics");
    // 253 trading days ≈ 365 calendar days
    const daily = Array.from({ length: 253 }, (_, i) => i * (365.25 / 252) * DAY);
    expect(periodsPerYearOf(daily)).toBeCloseTo(252, 6);
    const weekly = Array.from({ length: 53 }, (_, i) => i * 7 * DAY);
    expect(periodsPerYearOf(weekly)).toBeCloseTo(52.18, 1);
    expect(periodsPerYearOf([0, 1])).toBe(252);
  });

  it("annualizes weekly data with the right factor", () => {
    // 52 weekly steps of exactly +1%: annual return must be ~(1.01^52 − 1), not ^252
    const values = Array.from({ length: 53 }, (_, i) => 100 * 1.01 ** i);
    expect(riskStats(values, 0, 52)!.annualReturn).toBeCloseTo(1.01 ** 52 - 1, 6);
  });
});
