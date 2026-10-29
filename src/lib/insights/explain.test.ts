import { describe, expect, it } from "vitest";
import { explainInsight } from "./explain";
import type { Insight } from "./types";
import type { Position } from "../portfolio/types";

const pos: Position = {
  symbol: "VFLO",
  shares: 100,
  costBasis: 5230,
  avgCost: 52.3,
  price: 53.89,
  marketValue: 5389,
  unrealizedPL: 159,
  unrealizedPLPct: 0.0304,
  dayChange: -67.1,
  dayChangePct: -0.0123,
  weight: 0.38,
};
const insight = (id: string, title = "t"): Insight => ({ id, level: "risk", title, detail: "d", symbol: "VFLO", tags: [] });

describe("explainInsight", () => {
  it("concentration: says what a 10% move does to the whole portfolio, in % and $", () => {
    const e = explainInsight(insight("concentration-VFLO"), pos);
    expect(e.meaning).toMatch(/a 10% move in VFLO moves your whole portfolio about 3\.8% \(\$538\.90\)/);
    expect(e.consider.join(" ")).toMatch(/\$1,077\.80 or \$1,616\.70/);
    expect(e.facts.map((f) => f.label)).toContain("Share of your portfolio");
  });

  it("earnings: sizes a 5% / 10% move on the position", () => {
    const e = explainInsight(insight("earnings-VFLO"), pos);
    expect(e.meaning).toMatch(/5% move would be about \$269\.45; a 10% move about \$538\.90/);
  });

  it("every kind has facts, a meaning, things to consider and an assistant prompt that rules out advice", () => {
    for (const id of ["concentration-VFLO", "earnings-VFLO", "move-VFLO", "gain-VFLO", "loss-VFLO", "sentiment-VFLO"]) {
      const e = explainInsight(insight(id, "VFLO title"), pos);
      expect(e.facts.length).toBeGreaterThan(0);
      expect(e.meaning.length).toBeGreaterThan(40);
      expect(e.consider.length).toBe(3);
      expect(e.askPrompt).toMatch(/"VFLO title"/);
      expect(e.askPrompt).toMatch(/don't tell me whether to buy, sell or hold/);
    }
  });

  it("never phrases a consideration as an instruction to trade", () => {
    for (const id of ["concentration-VFLO", "earnings-VFLO", "move-VFLO", "gain-VFLO", "loss-VFLO", "sentiment-VFLO", "portfolio-day-move"]) {
      for (const c of explainInsight(insight(id), pos).consider) expect(c).not.toMatch(/^(sell|buy|hold|trim|add)\b/i);
    }
  });

  it("portfolio-wide moves use the summary, and unknown kinds fall back to the card's own text", () => {
    const summary = { marketValue: 14247.03, costBasis: 0, unrealizedPL: 0, unrealizedPLPct: 0, dayChange: 212.53, dayChangePct: 0.0151, positionsCount: 9, unpriced: [] };
    expect(explainInsight({ ...insight("portfolio-day-move"), symbol: undefined }, null, summary).facts[0]).toEqual({ label: "Portfolio value", value: "$14,247.03" });
    expect(explainInsight(insight("something-new")).meaning).toBe("d");
  });
});
