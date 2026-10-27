import { afterEach, describe, expect, it, vi } from "vitest";
import { TwelveDataProvider } from "./twelvedata-provider";

/** Fake /time_series: one daily bar per requested symbol; records each batch. */
function mockTimeSeries() {
  const batches: string[][] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL) => {
      const syms = (url.searchParams.get("symbol") ?? "").split(",");
      batches.push(syms);
      const one = (s: string) => ({ meta: { symbol: s }, values: [{ datetime: "2026-10-26", close: "10" }], status: "ok" });
      const body = syms.length === 1 ? one(syms[0]) : Object.fromEntries(syms.map((s) => [s, one(s)]));
      return new Response(JSON.stringify(body));
    }),
  );
  return batches;
}

afterEach(() => vi.unstubAllGlobals());

describe("TwelveDataProvider.getCandles credit use", () => {
  it("spends the credits that are free instead of waiting for a full batch", async () => {
    const batches = mockTimeSeries();
    const p = new TwelveDataProvider("test");
    await p.getCandles(["A", "B", "C"], "1Y"); // 3 of 8 credits used this minute
    const r = await p.getCandles(["D", "E", "F", "G", "H", "I"], "1Y");
    // 5 credits were left: those 5 load now, the 6th waits for the next minute.
    expect(batches[1]).toEqual(["D", "E", "F", "G", "H"]);
    expect(Object.keys(r).sort()).toEqual(["D", "E", "F", "G", "H"]);
  });

  it("spends nothing on a request the browser has abandoned", async () => {
    const batches = mockTimeSeries();
    const p = new TwelveDataProvider("test");
    const ctrl = new AbortController();
    ctrl.abort();
    const r = await p.getCandles(["A", "B"], "1Y", { signal: ctrl.signal });
    expect(batches).toHaveLength(0);
    expect(r).toEqual({});
    // …and the credits are still there for the next request.
    await p.getCandles(["C", "D", "E", "F", "G", "H", "I", "J"], "1Y");
    expect(batches[0]).toHaveLength(8);
  });

  it("reuses a downloaded series without spending credits", async () => {
    const batches = mockTimeSeries();
    const p = new TwelveDataProvider("test");
    await p.getCandles(["A"], "1Y");
    const r = await p.getCandles(["A"], "1M"); // same daily base series
    expect(batches).toHaveLength(1);
    expect(r.A).toHaveLength(1);
  });
});
