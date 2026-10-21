import { describe, expect, it } from "vitest";
import { buildCandles, priceAt, quoteParts } from "./price-model";
import { RANGES } from "../ranges";
import type { RangeKey } from "../types";

describe("priceAt", () => {
  it("is deterministic for the same inputs", () => {
    const now = 1_726_000_000_000;
    const a = priceAt("AAPL", now - 5000, now);
    const b = priceAt("AAPL", now - 5000, now);
    expect(a).toBe(b);
  });

  it("always returns a positive price", () => {
    const now = 1_726_000_000_000;
    for (const sym of ["AAPL", "NVDA", "ZZZZ", "FOO", "SPY"]) {
      for (let i = 0; i < 50; i++) {
        expect(priceAt(sym, now - i * 3_600_000, now)).toBeGreaterThan(0);
      }
    }
  });

  it("differs between distinct symbols", () => {
    const now = 1_726_000_000_000;
    expect(priceAt("AAPL", now, now)).not.toBe(priceAt("MSFT", now, now));
  });
});

describe("candle / quote consistency", () => {
  it("pins the last candle close to the live price and the quote", () => {
    const now = 1_726_000_000_000;
    const range: RangeKey = "1D";
    const candles = buildCandles("NVDA", range, now);
    const last = candles[candles.length - 1];
    const spot = priceAt("NVDA", now, now);
    const q = quoteParts("NVDA", now);
    expect(last.c).toBe(spot);
    expect(q.price).toBe(spot);
    expect(last.t).toBe(now);
  });

  it("produces the configured number of candles per range", () => {
    const now = 1_726_000_000_000;
    (Object.keys(RANGES) as RangeKey[]).forEach((key) => {
      const candles = buildCandles("AAPL", key, now);
      expect(candles).toHaveLength(RANGES[key].points);
    });
  });

  it("keeps candle high >= low and brackets open/close", () => {
    const now = 1_726_000_000_000;
    for (const c of buildCandles("AMZN", "1W", now)) {
      expect(c.h).toBeGreaterThanOrEqual(c.l);
      expect(c.h).toBeGreaterThanOrEqual(Math.max(c.o, c.c));
      expect(c.l).toBeLessThanOrEqual(Math.min(c.o, c.c));
    }
  });
});

describe("nextEarnings (demo)", () => {
  it("always lands on a weekday", async () => {
    const { nextEarnings } = await import("./price-model");
    const start = Date.parse("2026-10-21T15:00:00Z");
    for (const sym of ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "JNJ", "XYZ", "ABC"]) {
      for (let d = 0; d < 7; d++) {
        const day = new Date(nextEarnings(sym, start + d * 86_400_000)).getDay();
        expect([0, 6]).not.toContain(day);
      }
    }
  });
});
