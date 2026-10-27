import { describe, expect, it } from "vitest";
import { addBarsPage, finishSeries, isRegularSession, nyClock, sliceAlpaca } from "./map";
import type { Candle } from "../types";

// 2026-10-27 is a Tuesday; New York is on EDT (UTC−4), so 9:30 ET = 13:30Z.
const at = (iso: string) => Date.parse(iso);
const bar = (t: string, c: number) => ({ t, o: c, h: c, l: c, c, v: 10, n: 1, vw: c });

describe("nyClock / isRegularSession", () => {
  it("reads New York wall-clock time from UTC instants (incl. DST)", () => {
    expect(nyClock(at("2026-10-27T13:30:00Z"))).toEqual({ date: "2026-10-27", minute: 9 * 60 + 30 });
    expect(nyClock(at("2026-12-01T14:30:00Z")).minute).toBe(9 * 60 + 30); // EST: UTC−5
    expect(nyClock(at("2026-10-28T02:00:00Z")).date).toBe("2026-10-27"); // 10pm ET the day before
  });
  it("keeps 9:30–16:00 ET bars only", () => {
    expect(isRegularSession(at("2026-10-27T13:25:00Z"))).toBe(false); // 9:25 pre-market
    expect(isRegularSession(at("2026-10-27T13:30:00Z"))).toBe(true);
    expect(isRegularSession(at("2026-10-27T19:55:00Z"))).toBe(true); // 15:55
    expect(isRegularSession(at("2026-10-27T20:00:00Z"))).toBe(false); // 16:00 after-hours
  });
});

describe("addBarsPage", () => {
  it("collects bars across pages and ignores junk", () => {
    const into: Record<string, Candle[]> = {};
    addBarsPage(into, { bars: { AAPL: [bar("2026-10-27T13:30:00Z", 1)] }, next_page_token: "x" });
    addBarsPage(into, { bars: { AAPL: [bar("2026-10-27T13:35:00Z", 2)], MSFT: [{ t: "bad" }] } });
    addBarsPage(into, { bars: null });
    expect(into.AAPL.map((k) => k.c)).toEqual([1, 2]);
    expect(into.MSFT).toEqual([]);
  });
});

describe("finishSeries", () => {
  const raw = () => ({
    AAPL: [
      { t: at("2026-10-27T13:40:00Z"), o: 3, h: 3, l: 3, c: 3, v: 1 },
      { t: at("2026-10-27T13:30:00Z"), o: 1, h: 1, l: 1, c: 1, v: 1 },
      { t: at("2026-10-27T13:35:00Z"), o: 2, h: 2, l: 2, c: 2, v: 1 },
      { t: at("2026-10-27T12:00:00Z"), o: 9, h: 9, l: 9, c: 9, v: 1 }, // pre-market
    ],
    VFLO: [
      { t: at("2026-10-27T13:30:00Z"), o: 50, h: 50, l: 50, c: 50, v: 1 },
      // no trade 13:35
      { t: at("2026-10-27T13:40:00Z"), o: 51, h: 51, l: 51, c: 51, v: 1 },
    ],
  });

  it("sorts, drops extended hours and fills a thin fund's missing bars", () => {
    const out = finishSeries(raw(), ["AAPL", "VFLO", "NOPE"], true);
    expect(out.AAPL.map((k) => k.c)).toEqual([1, 2, 3]);
    expect(out.VFLO.map((k) => [k.t, k.c])).toEqual([
      [at("2026-10-27T13:30:00Z"), 50],
      [at("2026-10-27T13:35:00Z"), 50], // carried forward
      [at("2026-10-27T13:40:00Z"), 51],
    ]);
    expect(out.NOPE).toEqual([]); // vendor has nothing
  });

  it("keeps extended-hours-free daily bars as they are", () => {
    const out = finishSeries({ A: [{ t: at("2026-10-27T04:00:00Z"), o: 1, h: 1, l: 1, c: 1, v: 1 }] }, ["A"], false);
    expect(out.A).toHaveLength(1);
  });

  it("never carries a price across sessions", () => {
    const out = finishSeries(
      {
        A: [
          { t: at("2026-10-26T19:55:00Z"), o: 1, h: 1, l: 1, c: 1, v: 1 },
          { t: at("2026-10-27T13:35:00Z"), o: 2, h: 2, l: 2, c: 2, v: 1 },
        ],
        B: [
          { t: at("2026-10-26T19:55:00Z"), o: 5, h: 5, l: 5, c: 5, v: 1 },
          { t: at("2026-10-27T13:30:00Z"), o: 6, h: 6, l: 6, c: 6, v: 1 },
          { t: at("2026-10-27T13:35:00Z"), o: 7, h: 7, l: 7, c: 7, v: 1 },
        ],
      },
      ["A", "B"],
      true,
    );
    // A didn't trade at 13:30 on the 27th: no bar invented from the 26th's close.
    expect(out.A.map((k) => k.c)).toEqual([1, 2]);
  });
});

describe("sliceAlpaca", () => {
  const five = (iso: string, c: number): Candle => ({ t: at(iso), o: c, h: c, l: c, c, v: 1 });
  const series = [
    five("2026-10-26T19:50:00Z", 1),
    five("2026-10-26T19:55:00Z", 2),
    five("2026-10-27T13:30:00Z", 3),
    five("2026-10-27T13:35:00Z", 4),
  ];
  it("1D = the latest session only", () => {
    expect(sliceAlpaca(series, "1D").map((k) => k.c)).toEqual([3, 4]);
  });
  it("4H = the last 48 bars; 1W = the last 7 days", () => {
    expect(sliceAlpaca(series, "4H")).toHaveLength(4);
    const old = five("2026-10-19T13:30:00Z", 0);
    expect(sliceAlpaca([old, ...series], "1W").map((k) => k.c)).toEqual([1, 2, 3, 4]);
  });
});
