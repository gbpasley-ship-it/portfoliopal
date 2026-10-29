import { describe, expect, it } from "vitest";
import { getMarketSnapshot } from "./snapshot";
import { MockProvider } from "./mock/mock-provider";
import type { MarketDataProvider } from "./provider";

describe("getMarketSnapshot", () => {
  it("returns indexes and sectors from the quote feed", async () => {
    const s = await getMarketSnapshot(new MockProvider());
    expect(s?.indexes.map((r) => r.symbol)).toEqual(["SPY", "QQQ", "DIA", "IWM"]);
    expect(s?.sectors).toHaveLength(11);
    expect(s!.asOf).toBeGreaterThan(0);
  });

  it("is null when quotes fail or take too long — the chat goes on without it", async () => {
    const failing = { getQuotes: async () => Promise.reject(new Error("429")) } as unknown as MarketDataProvider;
    expect(await getMarketSnapshot(failing)).toBeNull();
    const slow = { getQuotes: () => new Promise(() => {}) } as unknown as MarketDataProvider;
    expect(await getMarketSnapshot(slow, 20)).toBeNull();
  });
});
