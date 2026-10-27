import { afterEach, describe, expect, it, vi } from "vitest";
import { AlpacaProvider } from "./alpaca-provider";
import { CandleRouter } from "../candle-router";
import { isAlpacaRange } from "./map";
import type { CandleSource } from "../provider";

/** Fake /v2/stocks/bars: daily bars for each requested symbol except UNKNOWN, split across two pages. */
function mockBars(status = 200) {
  const calls: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL, init: RequestInit) => {
      calls.push(url);
      expect((init.headers as Record<string, string>)["APCA-API-KEY-ID"]).toBe("id");
      if (status !== 200) return new Response("nope", { status });
      const syms = (url.searchParams.get("symbols") ?? "").split(",").filter((s) => s !== "UNKNOWN");
      const day = (d: number, c: number) => ({ t: `2026-10-${String(d).padStart(2, "0")}T04:00:00Z`, o: c, h: c, l: c, c, v: 1 });
      const second = url.searchParams.get("page_token") === "p2";
      const bars = Object.fromEntries(syms.map((s) => [s, second ? [day(27, 11)] : [day(26, 10)]]));
      return new Response(JSON.stringify({ bars, next_page_token: second ? null : "p2" }));
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("AlpacaProvider", () => {
  it("loads a whole portfolio in one request (following pagination)", async () => {
    const calls = mockBars();
    const p = new AlpacaProvider("id", "secret");
    const r = await p.getCandles(["vflo", "MU", "VST", "CRDO", "APLD", "AAPL", "MSFT", "NVDA", "TSLA"], "1Y");
    expect(calls).toHaveLength(2); // page 1 + page 2, not one per symbol
    expect(calls[0].searchParams.get("symbols")).toBe("VFLO,MU,VST,CRDO,APLD,AAPL,MSFT,NVDA,TSLA");
    expect(calls[0].searchParams.get("timeframe")).toBe("1Day");
    expect(calls[0].searchParams.get("feed")).toBe("sip");
    expect(r.VFLO.map((k) => k.c)).toEqual([10, 11]);
  });

  it("reuses a downloaded series across timeframes and remembers unknown tickers", async () => {
    const calls = mockBars();
    const p = new AlpacaProvider("id", "secret");
    const r = await p.getCandles(["AAPL", "UNKNOWN"], "1Y");
    expect(r.UNKNOWN).toEqual([]);
    await p.getCandles(["AAPL", "UNKNOWN"], "1M"); // same daily series
    expect(calls).toHaveLength(2);
  });

  it("throws on a vendor error so the cache can serve stale data", async () => {
    mockBars(403);
    const p = new AlpacaProvider("id", "secret");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(p.getCandles(["AAPL"], "1Y")).rejects.toThrow(/HTTP 403/);
  });

  it("reports its 15-minute delay", () => {
    expect(new AlpacaProvider("id", "secret").candleDelayMinutes()).toBe(15);
  });
});

describe("CandleRouter", () => {
  const source = (id: string, fail = false): CandleSource & { calls: string[] } => {
    const calls: string[] = [];
    return {
      id,
      calls,
      candleDelayMinutes: () => (id === "alpaca" ? 15 : 0),
      async getCandles(symbols, range) {
        calls.push(range);
        if (fail) throw new Error("down");
        return Object.fromEntries(symbols.map((s) => [s, [{ t: 1, o: 1, h: 1, l: 1, c: 1, v: 1 }]]));
      },
    };
  };

  it("sends 4H–MAX to Alpaca and minute timeframes to Twelve Data", async () => {
    const alpaca = source("alpaca");
    const twelve = source("twelvedata");
    const r = new CandleRouter(alpaca, twelve, isAlpacaRange);
    await r.getCandles(["A"], "1D");
    await r.getCandles(["A"], "5M");
    expect(alpaca.calls).toEqual(["1D"]);
    expect(twelve.calls).toEqual(["5M"]);
    expect(r.candleDelayMinutes("1D")).toBe(15);
    expect(r.candleDelayMinutes("5M")).toBe(0);
  });

  it("falls back to Twelve Data when Alpaca fails", async () => {
    const twelve = source("twelvedata");
    const r = new CandleRouter(source("alpaca", true), twelve, isAlpacaRange);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await r.getCandles(["A"], "1Y");
    expect(out.A).toHaveLength(1);
    expect(twelve.calls).toEqual(["1Y"]);
  });
});
