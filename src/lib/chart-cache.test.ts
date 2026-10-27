import { describe, expect, it } from "vitest";
import {
  CHART_CACHE_MAX_AGE,
  cacheAgeLabel,
  chartStatusNote,
  parseChartCache,
  pickCandles,
  pruneChartCache,
  saveCandles,
  type ChartCache,
} from "./chart-cache";
import type { Candle } from "./market/types";

const k = (t: number, c: number): Candle => ({ t, o: c, h: c, l: c, c, v: 100 });
const T0 = 1_800_000_000_000;
const MIN = 60_000;

describe("saveCandles", () => {
  it("saves only complete loads", () => {
    const partial = saveCandles({}, ["A", "B"], "1D", { A: [k(1, 10)], B: [] }, T0);
    expect(partial).toEqual({});
    const full = saveCandles({}, ["A", "B"], "1D", { A: [k(1, 10)], B: [k(1, 20)] }, T0);
    expect(full["1D"]?.A).toEqual({ s: T0, c: [[1, 10, 10, 10, 10, 100]] });
    expect(Object.keys(full["1D"] ?? {})).toEqual(["A", "B"]);
  });

  it("keeps other symbols and ranges, and prunes expired entries", () => {
    let c: ChartCache = saveCandles({}, ["OLD"], "5M", { OLD: [k(1, 1)] }, T0);
    c = saveCandles(c, ["X"], "1Y", { X: [k(1, 1)] }, T0);
    c = saveCandles(c, ["Y"], "1Y", { Y: [k(1, 2)] }, T0 + 30 * MIN);
    expect(c["5M"]).toBeUndefined(); // 5M entries expire after 20 min
    expect(Object.keys(c["1Y"] ?? {}).sort()).toEqual(["X", "Y"]);
  });
});

describe("pickCandles", () => {
  const cache = saveCandles({}, ["A", "B"], "1W", { A: [k(1, 10)], B: [k(1, 20)] }, T0);

  it("prefers fresh data when it covers every symbol", () => {
    const fresh = { A: [k(2, 11)], B: [k(2, 21)] };
    expect(pickCandles(["A", "B"], "1W", fresh, cache, T0 + MIN)).toEqual({ candles: fresh, cachedAt: null });
  });

  it("falls back to the saved set while fresh data is incomplete — and says how old it is", () => {
    const r = pickCandles(["A", "B"], "1W", { A: [k(2, 11)], B: [] }, cache, T0 + 10 * MIN);
    expect(r.cachedAt).toBe(T0);
    expect(r.candles.A).toEqual([k(1, 10)]); // one consistent snapshot, not mixed
    expect(pickCandles(["A", "B"], "1W", null, cache, T0 + MIN).cachedAt).toBe(T0);
  });

  it("never draws a partial chart from the cache", () => {
    const r = pickCandles(["A", "B", "C"], "1W", null, cache, T0 + MIN);
    expect(r).toEqual({ candles: {}, cachedAt: null });
  });

  it("ignores a saved set past its timeframe's max age", () => {
    const r = pickCandles(["A", "B"], "1W", null, cache, T0 + CHART_CACHE_MAX_AGE["1W"] + 1);
    expect(r.cachedAt).toBeNull();
  });
});

describe("pruneChartCache / parseChartCache", () => {
  it("drops expired entries and empty ranges", () => {
    const c = saveCandles({}, ["A"], "1H", { A: [k(1, 1)] }, T0);
    expect(pruneChartCache(c, T0 + 21 * MIN)).toEqual({});
  });

  it("round-trips through JSON and rejects malformed data", () => {
    const c = saveCandles({}, ["A"], "1Y", { A: [k(1, 5)] }, T0);
    expect(parseChartCache(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(parseChartCache({ "1Y": { A: { s: "x", c: [] } }, ZZ: {} })).toEqual({});
    expect(parseChartCache([1, 2])).toEqual({});
    expect(parseChartCache({ "1Y": { A: { s: 1, c: [[1, 2, 3]] } } })).toEqual({});
  });
});

describe("cacheAgeLabel", () => {
  it("reads naturally", () => {
    expect(cacheAgeLabel(T0, T0 + 20_000)).toBe("just now");
    expect(cacheAgeLabel(T0, T0 + 12 * MIN)).toBe("12 min ago");
    expect(cacheAgeLabel(T0, T0 + 3 * 60 * MIN)).toBe("3 h ago");
    expect(cacheAgeLabel(T0, T0 + 26 * 60 * MIN)).toBe("yesterday");
  });
});

describe("chartStatusNote", () => {
  it("prefers the saved-chart note, then a delay note on intraday timeframes", () => {
    expect(chartStatusNote({ range: "1D", cachedAt: T0, delayMinutes: 15, now: T0 + 5 * MIN })).toBe(
      "Chart saved in this browser 5 min ago · updating…",
    );
    expect(chartStatusNote({ range: "1D", cachedAt: null, delayMinutes: 15, now: T0 })).toBe(
      "Chart delayed 15 min · prices above are live",
    );
    expect(chartStatusNote({ range: "1Y", cachedAt: null, delayMinutes: 15, now: T0 })).toBeNull();
    expect(chartStatusNote({ range: "1D", cachedAt: null, delayMinutes: 0, now: T0 })).toBeNull();
  });
});
