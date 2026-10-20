import { describe, expect, it } from "vitest";
import { MIN_GAP_MS, compareToSnapshot, describeSummary, shouldShowSummary, snapshotFrom } from "./since-last";

const prev = snapshotFrom({ NVDA: 200, AAPL: 300, TSLA: 400, BAD: NaN }, 1_000);

describe("shouldShowSummary", () => {
  it("only after a real gap, and never on a first visit", () => {
    expect(shouldShowSummary(null, 10 ** 12)).toBe(false);
    expect(shouldShowSummary(prev, 1_000 + MIN_GAP_MS - 1)).toBe(false);
    expect(shouldShowSummary(prev, 1_000 + MIN_GAP_MS)).toBe(true);
  });
});

describe("snapshotFrom", () => {
  it("drops unknown prices", () => {
    expect(prev.prices).toEqual({ NVDA: 200, AAPL: 300, TSLA: 400 });
  });
});

describe("compareToSnapshot", () => {
  it("prices today's shares then vs now and ranks movers by $ impact", () => {
    const s = compareToSnapshot(prev, { NVDA: 10, AAPL: 5, MSFT: 2 }, { NVDA: 220, AAPL: 297, MSFT: 500 });
    expect(s.valueThen).toBe(10 * 200 + 5 * 300); // 3500
    expect(s.valueNow).toBe(10 * 220 + 5 * 297); // 3685
    expect(s.change).toBe(185);
    expect(s.changePct).toBeCloseTo(185 / 3500);
    expect(s.movers.map((m) => [m.symbol, m.change])).toEqual([
      ["NVDA", 200],
      ["AAPL", -15],
    ]);
    expect(s.added).toEqual(["MSFT"]); // not counted as a gain
  });

  it("ignores holdings with no current price", () => {
    const s = compareToSnapshot(prev, { NVDA: 10 }, {});
    expect(s.movers).toEqual([]);
    expect(s.change).toBe(0);
  });
});

describe("describeSummary", () => {
  it("names the driver in plain English", () => {
    const s = compareToSnapshot(prev, { NVDA: 10, AAPL: 5, TSLA: 1 }, { NVDA: 220, AAPL: 291, TSLA: 360 });
    const d = describeSummary(s);
    // NVDA +$200, AAPL 5 × −9 = −$45, TSLA −$40 → +$115 on $3,900
    expect(d.headline).toBe("Your portfolio is up $115.00 (+2.9%).");
    expect(d.detail).toBe("NVDA drove most of that, up 10.0% (+$200.00). Also notable: AAPL −3.0%, TSLA −10.0%.");
  });

  it("says when nothing much happened", () => {
    const s = compareToSnapshot(prev, { NVDA: 10 }, { NVDA: 200.1 });
    expect(describeSummary(s)).toEqual({
      headline: "Your portfolio is about where you left it.",
      detail: "None of your holdings moved more than half a percent.",
    });
  });

  it("calls out a big mover against the overall direction", () => {
    const s = compareToSnapshot(prev, { NVDA: 10, AAPL: 10 }, { NVDA: 190, AAPL: 320 });
    expect(describeSummary(s).detail).toMatch(/^AAPL drove most of that/);
    // Portfolio down overall (−$60) while NVDA, the biggest single move, went up.
    const s2 = compareToSnapshot(prev, { NVDA: 5, AAPL: 4, TSLA: 2 }, { NVDA: 220, AAPL: 280, TSLA: 360 });
    expect(s2.change).toBe(5 * 20 - 4 * 20 - 2 * 40);
    expect(describeSummary(s2).detail).toMatch(/^NVDA moved the most, up 10.0%/);
  });

  it("mentions holdings added since the last visit", () => {
    const s = compareToSnapshot(prev, { NVDA: 1, AMD: 3 }, { NVDA: 200, AMD: 100 });
    expect(describeSummary(s).detail).toContain("New since then: AMD (not counted above).");
  });
});
