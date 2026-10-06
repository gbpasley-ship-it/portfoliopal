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
