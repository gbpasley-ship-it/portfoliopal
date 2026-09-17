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
