import { describe, expect, it, vi } from "vitest";

// composite.ts is server-only; in tests it's plain TypeScript.
vi.mock("server-only", () => ({}));

import { CompositeProvider } from "./composite";
import { CandleRouter } from "./candle-router";
import { InstrumentAwareProvider } from "./instrument-provider";
import { MockProvider } from "./mock/mock-provider";
import type { CandleSource, MarketDataProvider } from "./provider";
import type { Candle, Quote } from "./types";

const quote = (symbol: string, price: number): Quote => ({
  symbol,
  price,
  previousClose: price,
  dayChange: 0,
  dayChangePct: 0,
  currency: "USD",
  time: 0,
});
const bar: Candle = { t: 1, o: 1, h: 1, l: 1, c: 1, v: 1 };

/** A quotes source that only knows `known`, recording every symbol asked for. */
function quotesFrom(known: Record<string, number>, opts: { failAll?: boolean } = {}) {
  const asked: string[][] = [];
  return {
    asked,
    getQuotes: vi.fn(async (symbols: string[]) => {
      asked.push(symbols);
      if (opts.failAll) throw new Error("HTTP 403");
      return Object.fromEntries(symbols.filter((s) => s in known).map((s) => [s, quote(s, known[s])]));
    }),
  };
}

describe("InstrumentAwareProvider", () => {
  it("prices cash at $1 and never sends cash, crypto or non-US tickers to the vendor", async () => {
    const inner = new MockProvider();
    const spy = vi.spyOn(inner, "getQuotes");
    const p = new InstrumentAwareProvider(inner);
    const q = await p.getQuotes(["AAPL", "SPAXX**", "BTC-USD", "SHOP.TO", "brk-b"]);
    expect(spy).toHaveBeenCalledWith(["AAPL", "BRK.B"]);
    expect(q.SPAXX).toMatchObject({ price: 1, dayChange: 0 });
    expect(q["BTC-USD"]).toBeUndefined();
    expect(q["SHOP.TO"]).toBeUndefined();
  });

  it("asks for no candles, news or earnings it can't have", async () => {
    const inner = new MockProvider();
    const candles = vi.spyOn(inner, "getCandles");
    const p = new InstrumentAwareProvider(inner);
    await p.getCandles(["AAPL", "SPAXX", "ETH-USD"], "1D");
    expect(candles).toHaveBeenCalledWith(["AAPL"], "1D", undefined);
    expect(await p.getCompanyNews("FXAIX")).toEqual([]);
    expect(await p.getEarnings("SPAXX")).toEqual([]);
    expect(await p.getProfile("SPAXX")).toEqual({ symbol: "SPAXX", name: "Cash & money market" });
  });
});

describe("CompositeProvider mutual-fund quotes", () => {
  const primaryWith = (q: ReturnType<typeof quotesFrom>) =>
    ({ ...new MockProvider(), id: "finnhub", isLive: true, newsLive: true, getQuotes: q.getQuotes }) as unknown as MarketDataProvider;
  const candles: CandleSource = { id: "c", getCandles: async () => ({}) };

  it("fills funds the primary can't quote from the fallback, and reuses the answer", async () => {
    const primary = quotesFrom({ AAPL: 200 });
    const funds = quotesFrom({ FXAIX: 269.18 });
    const c = new CompositeProvider(primaryWith(primary), candles, funds);
    const first = await c.getQuotes(["AAPL", "FXAIX", "ZZZZX"]);
    expect(first.AAPL.price).toBe(200);
    expect(first.FXAIX.price).toBe(269.18);
    await c.getQuotes(["AAPL", "FXAIX", "ZZZZX"]);
    expect(funds.asked).toEqual([["FXAIX", "ZZZZX"]]); // second poll: cached, misses too
  });

  it("still prices funds when the primary rejects the whole request", async () => {
    const c = new CompositeProvider(primaryWith(quotesFrom({}, { failAll: true })), candles, quotesFrom({ FXAIX: 1 }));
    expect((await c.getQuotes(["FXAIX"])).FXAIX.price).toBe(1);
  });

  it("only asks the fallback about mutual funds", async () => {
    const funds = quotesFrom({});
    const c = new CompositeProvider(primaryWith(quotesFrom({})), candles, funds);
    await c.getQuotes(["UNKNOWN"]);
    expect(funds.asked).toEqual([]);
  });
});

describe("CandleRouter fills symbols the primary doesn't carry", () => {
  it("asks the fallback for just the empty ones", async () => {
    const asked: string[][] = [];
    const alpaca: CandleSource = { id: "alpaca", getCandles: async () => ({ AAPL: [bar], FXAIX: [] }) };
    const twelve: CandleSource = {
      id: "twelvedata",
      getCandles: async (s) => {
        asked.push(s);
        return { FXAIX: [bar] };
      },
    };
    const r = new CandleRouter(alpaca, twelve, () => true);
    const out = await r.getCandles(["AAPL", "FXAIX"], "1Y");
    expect(asked).toEqual([["FXAIX"]]);
    expect(out.FXAIX).toHaveLength(1);
    expect(out.AAPL).toHaveLength(1);
  });
});
