import { describe, expect, it } from "vitest";
import { ambiguityNote, cashQuote, instrumentKind, isFlatOnChart, isPriceable, normalizeSymbol } from "./instruments";

describe("normalizeSymbol", () => {
  it("writes class shares with a dot, like the exchanges", () => {
    expect(normalizeSymbol("BRK-B")).toBe("BRK.B");
    expect(normalizeSymbol("brk/b")).toBe("BRK.B");
    expect(normalizeSymbol(" BF B ")).toBe("BF.B");
    expect(normalizeSymbol("BRK.B")).toBe("BRK.B");
  });
  it("drops broker markers and leaves everything else alone", () => {
    expect(normalizeSymbol("SPAXX**")).toBe("SPAXX");
    expect(normalizeSymbol("aapl")).toBe("AAPL");
    expect(normalizeSymbol("BTC-USD")).toBe("BTC-USD"); // 3-letter suffix: not a share class
  });
});

describe("instrumentKind", () => {
  it.each([
    ["AAPL", "stock"],
    ["BRK-B", "stock"],
    ["VOO", "stock"],
    ["BTC", "stock"], // a real ETF
    ["FXAIX", "fund"],
    ["VTSAX", "fund"],
    ["SPAXX**", "cash"],
    ["VMFXX", "cash"],
    ["SWVXX", "cash"],
    ["CASH", "cash"],
    ["BTC-USD", "crypto"],
    ["ETHUSD", "crypto"],
    ["SOL/USDT", "crypto"],
    ["SHOP.TO", "foreign"],
    ["7203.T", "foreign"],
  ])("%s → %s", (sym, kind) => {
    expect(instrumentKind(sym)).toBe(kind);
  });

  it("only crypto and non-US listings are unpriceable", () => {
    expect(["AAPL", "FXAIX", "SPAXX"].every(isPriceable)).toBe(true);
    expect(["BTC-USD", "SHOP.TO"].some(isPriceable)).toBe(false);
  });
});

describe("chart treatment", () => {
  it("cash is always flat; funds are flat intraday but use daily bars on 1M/1Y/MAX", () => {
    expect(isFlatOnChart("SPAXX", "1Y")).toBe(true);
    expect(isFlatOnChart("FXAIX", "1D")).toBe(true);
    expect(isFlatOnChart("FXAIX", "1W")).toBe(true);
    expect(isFlatOnChart("FXAIX", "1Y")).toBe(false);
    expect(isFlatOnChart("AAPL", "1D")).toBe(false);
  });
  it("cash quotes are $1.00 with no change", () => {
    expect(cashQuote("spaxx**", 5)).toMatchObject({ symbol: "SPAXX", price: 1, previousClose: 1, dayChange: 0 });
  });
  it("warns where an ETF ticker looks like a coin", () => {
    expect(ambiguityNote("btc")).toMatch(/Grayscale Bitcoin Mini Trust/);
    expect(ambiguityNote("AAPL")).toBeUndefined();
  });
});
