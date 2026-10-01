import { describe, expect, it } from "vitest";
import { MAX_IMAGES, parseExtraction, parseImageDataUrls } from "./extract";

describe("parseExtraction", () => {
  it("passes through well-formed output", () => {
    const raw = {
      positions: [
        {
          symbol: "AAPL",
          name: "Apple",
          shares: 10,
          avg_cost: 150,
          total_cost: null,
          market_value: 2300,
          total_gain: 800,
          ticker_inferred: false,
        },
      ],
      skipped: [{ label: "Cash", reason: "Cash balance" }],
      not_holdings: false,
    };
    expect(parseExtraction(raw)).toEqual(raw);
  });

  it("coerces malformed fields to unknown rather than trusting them", () => {
    const res = parseExtraction({
      positions: [{ symbol: 42, shares: "10", avg_cost: Infinity, ticker_inferred: "yes" }, null, "x"],
      skipped: "nope",
    });
    expect(res).toEqual({
      positions: [
        {
          symbol: "",
          name: null,
          shares: null,
          avg_cost: null,
          total_cost: null,
          market_value: null,
          total_gain: null,
          ticker_inferred: false,
        },
      ],
      skipped: [],
      not_holdings: false,
    });
  });

  it("survives non-object input", () => {
    expect(parseExtraction(null)).toEqual({ positions: [], skipped: [], not_holdings: false });
  });
});

describe("parseImageDataUrls", () => {
  const png = "data:image/png;base64,iVBORw0KGgo=";

  it("accepts image data URLs", () => {
    expect(parseImageDataUrls([png])).toEqual([{ mediaType: "image/png", data: "iVBORw0KGgo=" }]);
  });

  it("rejects empty, too many, wrong type, and oversized", () => {
    expect(parseImageDataUrls([])).toMatch(/at least one/);
    expect(parseImageDataUrls("x")).toMatch(/at least one/);
    expect(parseImageDataUrls(Array(MAX_IMAGES + 1).fill(png))).toMatch(/Up to/);
    expect(parseImageDataUrls(["data:application/pdf;base64,AAAA"])).toMatch(/PNG, JPEG/);
    expect(parseImageDataUrls(["data:image/svg+xml;base64,AAAA"])).toMatch(/PNG, JPEG/);
    expect(parseImageDataUrls([`data:image/jpeg;base64,${"A".repeat(7_000_000)}`])).toMatch(/too large/);
  });
});
