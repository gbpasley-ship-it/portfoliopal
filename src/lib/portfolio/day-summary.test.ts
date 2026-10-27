import { describe, expect, it } from "vitest";
import { daySentence, summarizeDay } from "./day-summary";
import type { Position } from "./types";

const pos = (symbol: string, marketValue: number, dayChange: number): Position => ({
  symbol,
  shares: 1,
  costBasis: marketValue,
  avgCost: marketValue,
  price: marketValue,
  marketValue,
  unrealizedPL: 0,
  unrealizedPLPct: 0,
  dayChange,
  dayChangePct: dayChange / marketValue,
  weight: 0,
});
const text = (parts: ReturnType<typeof daySentence>) => parts.map((p) => p.text).join("");

describe("summarizeDay / daySentence", () => {
  it("names the biggest $ gainer and loser, flagging the largest holding", () => {
    const s = summarizeDay([pos("VFLO", 5389, -67.1), pos("MU", 1866.38, 58.9), pos("VST", 1140, 220.73)])!;
    expect(s.total).toBeCloseTo(212.53);
    expect(s.topGain?.symbol).toBe("VST");
    expect(text(daySentence(s))).toBe(
      "You're up $212.53 today. VST added about $221; VFLO — your biggest position — cost you about $67.",
    );
  });

  it("tones the money figures for coloring", () => {
    const parts = daySentence(summarizeDay([pos("A", 100, 5), pos("B", 50, -2)])!);
    expect(parts.filter((p) => p.tone).map((p) => [p.text, p.tone])).toEqual([
      ["$3.00", "up"],
      ["$5.00", "up"],
      ["$2.00", "down"],
    ]);
  });

  it("handles one-sided and flat days", () => {
    expect(text(daySentence(summarizeDay([pos("A", 100, -3), pos("B", 50, -1)])!))).toBe(
      "You're down $4.00 today. A — your biggest position — cost you the most, about $3.00.",
    );
    expect(text(daySentence(summarizeDay([pos("A", 100, 0)])!))).toBe("You're flat today.");
  });

  it("ignores holdings without a live price, and returns null with none", () => {
    const s = summarizeDay([pos("A", 100, 2), { ...pos("B", 500, NaN), marketValue: NaN }])!;
    expect(s.total).toBe(2);
    expect(s.topGain?.isLargest).toBe(true);
    expect(summarizeDay([])).toBeNull();
  });
});
