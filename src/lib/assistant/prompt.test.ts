import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "./prompt";

describe("buildSystemPrompt", () => {
  it("always forbids giving investment advice", () => {
    const p = buildSystemPrompt({});
    expect(p.toLowerCase()).toContain("not a financial advisor");
    expect(p.toLowerCase()).toContain("never tell the person to buy");
  });

  it("includes the person's holdings when provided", () => {
    const p = buildSystemPrompt({
      portfolio: {
        totalValue: 48000,
        dayChangePct: -0.004,
        totalReturnPct: 0.32,
        demo: false,
        holdings: [
          { symbol: "NVDA", name: "NVIDIA Corporation", weightPct: 22, unrealizedPLPct: 0.5, dayChangePct: 0.01 },
        ],
      },
    });
    expect(p).toContain("NVDA");
    expect(p).toContain("NVIDIA Corporation");
    expect(p).toContain("$48,000");
  });

  it("adds a demo-data caveat when in demo mode", () => {
    const p = buildSystemPrompt({ portfolio: { demo: true, holdings: [] } });
    expect(p.toLowerCase()).toContain("demo mode");
    expect(p.toLowerCase()).toContain("simulated");
  });

  it("does not add the demo caveat when live", () => {
    const p = buildSystemPrompt({ portfolio: { demo: false, holdings: [{ symbol: "AAPL" }] } });
    expect(p.toLowerCase()).not.toContain("simulated sample data");
  });

  it("always forbids describing current market conditions it wasn't given", () => {
    const p = buildSystemPrompt({});
    expect(p).toContain("no live market feed");
    expect(p).toContain("unless that fact appears in the context");
  });

  it("labels headlines as simulated in demo mode, and as real when live", () => {
    const headlines = ["Stocks edge higher as investors weigh rate outlook"];
    const demo = buildSystemPrompt({ portfolio: { demo: true, holdings: [] }, marketHeadlines: headlines });
    expect(demo).toContain("SIMULATED for demo mode");
    expect(demo).toContain(headlines[0]);
    const live = buildSystemPrompt({ portfolio: { demo: false, holdings: [] }, marketHeadlines: headlines });
    expect(live).toContain("Recent market headlines for context");
    expect(live).not.toContain("SIMULATED");
  });

  it("includes the article the user is asking about", () => {
    const p = buildSystemPrompt({
      article: {
        headline: "Chipmaker rallies ahead of earnings",
        summary: "Analysts weigh in.",
        source: "Reuters",
        symbol: "NVDA",
      },
    });
    expect(p).toContain("Chipmaker rallies ahead of earnings");
    expect(p).toContain("NVDA");
  });
});

describe("live market snapshot", () => {
  const market = {
    asOf: Date.parse("2026-10-29T18:30:00Z"), // 2:30 PM ET
    indexes: [
      { label: "S&P 500", symbol: "SPY", price: 598.12, changePct: -0.0123 },
      { label: "Nasdaq-100", symbol: "QQQ", price: 512.4, changePct: -0.0187 },
    ],
    sectors: [
      { label: "Energy", symbol: "XLE", price: 91.2, changePct: 0.008 },
      { label: "Technology", symbol: "XLK", price: 240.5, changePct: -0.025 },
    ],
  };

  it("gives the real numbers and tells the assistant it HAS live data", () => {
    const p = buildSystemPrompt({ market });
    expect(p).toContain("You DO have live market data");
    expect(p).not.toContain("no live market feed");
    expect(p).toContain("S&P 500 (SPY): -1.23% today, at $598.12");
    expect(p).toMatch(/latest at Thu, Oct 29, 2:30 PM ET/);
  });

  it("lists sectors best to worst, and still forbids inventing a cause", () => {
    const p = buildSystemPrompt({ market });
    expect(p.indexOf("Energy (XLE)")).toBeLessThan(p.indexOf("Technology (XLK)"));
    expect(p).toContain("don't make up a reason");
  });

  it("falls back to the no-live-data rule without a snapshot", () => {
    expect(buildSystemPrompt({})).toContain("no live market feed");
  });
});
