import { describe, expect, it } from "vitest";
import { RuleBasedInsightEngine } from "./engine";
import type { InsightContext } from "./types";
import type { Position, PortfolioSummary } from "../portfolio/types";

const engine = new RuleBasedInsightEngine();
const NOW = 1_726_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

function position(overrides: Partial<Position> = {}): Position {
  return {
    symbol: "AAPL",
    name: "Apple Inc.",
    shares: 10,
    costBasis: 1000,
    avgCost: 100,
    price: 110,
    marketValue: 1100,
    unrealizedPL: 100,
    unrealizedPLPct: 0.1,
    dayChange: 5,
    dayChangePct: 0.005,
    weight: 0.2,
    ...overrides,
  };
}

function summaryFrom(positions: Position[]): PortfolioSummary {
  const marketValue = positions.reduce((s, p) => s + p.marketValue, 0);
  const costBasis = positions.reduce((s, p) => s + p.costBasis, 0);
  const dayChange = positions.reduce((s, p) => s + p.dayChange, 0);
  return {
    marketValue,
    costBasis,
    unrealizedPL: marketValue - costBasis,
    unrealizedPLPct: costBasis ? (marketValue - costBasis) / costBasis : 0,
    dayChange,
    dayChangePct: 0.001,
    positionsCount: positions.length,
    unpriced: [],
  };
}

function ctx(positions: Position[], extra: Partial<InsightContext> = {}): InsightContext {
  return {
    positions,
    summary: summaryFrom(positions),
    profiles: {},
    now: NOW,
    ...extra,
  };
}

describe("RuleBasedInsightEngine", () => {
  it("returns nothing for an empty portfolio", () => {
    expect(engine.generate(ctx([]))).toEqual([]);
  });

  it("flags a concentrated position", () => {
    const out = engine.generate(ctx([position({ weight: 0.45 })]));
    expect(out.some((i) => i.id === "concentration-AAPL" && i.level === "risk")).toBe(true);
  });

  it("does not flag concentration below the threshold", () => {
    const out = engine.generate(ctx([position({ weight: 0.2 })]));
    expect(out.some((i) => i.id === "concentration-AAPL")).toBe(false);
  });

  it("flags an upcoming earnings report", () => {
    const out = engine.generate(
      ctx([position()], {
        profiles: { AAPL: { symbol: "AAPL", name: "Apple Inc.", nextEarnings: NOW + 3 * DAY } },
      }),
    );
    const earnings = out.find((i) => i.id === "earnings-AAPL");
    expect(earnings).toBeDefined();
    expect(earnings?.tags).toContain("earnings");
  });

  it("does not flag earnings that are far away", () => {
    const out = engine.generate(
      ctx([position()], {
        profiles: { AAPL: { symbol: "AAPL", name: "Apple Inc.", nextEarnings: NOW + 30 * DAY } },
      }),
    );
    expect(out.some((i) => i.id === "earnings-AAPL")).toBe(false);
  });

  it("celebrates a large unrealized gain and warns on a large loss", () => {
    const gain = engine.generate(ctx([position({ unrealizedPLPct: 0.4 })]));
    expect(gain.some((i) => i.id === "gain-AAPL" && i.level === "positive")).toBe(true);

    const loss = engine.generate(ctx([position({ unrealizedPLPct: -0.25 })]));
    expect(loss.some((i) => i.id === "loss-AAPL" && i.level === "risk")).toBe(true);
  });

  it("sorts risks ahead of informational items", () => {
    const out = engine.generate(
      ctx([position({ weight: 0.5, unrealizedPLPct: -0.25, dayChangePct: 0.06 })]),
    );
    expect(out.length).toBeGreaterThan(1);
    expect(out[0].level).toBe("risk");
  });
});

describe("cash holdings", () => {
  it("never flags a large cash position as concentration risk", () => {
    const out = engine.generate(ctx([position({ symbol: "SPAXX", weight: 0.6 })]));
    expect(out.some((i) => i.symbol === "SPAXX")).toBe(false);
  });
});
