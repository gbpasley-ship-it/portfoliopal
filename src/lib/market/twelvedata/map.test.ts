import { describe, expect, it } from "vitest";
import {
  isTwelveError,
  mapQuote,
  parseQuotesResponse,
  parseSearchResponse,
  parseTimeSeriesResponse,
  rangeToInterval,
  sliceForRange,
} from "./map";
import { RANGES } from "../ranges";
import type { RangeKey } from "../types";

// Real payloads captured from api.twelvedata.com (demo key).
const AAPL_QUOTE = {
  symbol: "AAPL",
  name: "Apple Inc.",
  exchange: "NASDAQ",
  currency: "USD",
  datetime: "2026-09-15",
  timestamp: 1789479000,
  last_quote_at: 1789489320,
  open: "330.445",
  high: "331.59",
  low: "328.41",
  close: "330.67",
  volume: "458122",
  previous_close: "333.079987",
  change: "-2.40999",
  percent_change: "-0.72354590",
};

const TIME_SERIES_5MIN = {
  meta: { symbol: "AAPL", interval: "5min", currency: "USD", exchange: "NASDAQ" },
  values: [
    { datetime: "2026-09-15 12:20:00", open: "330.275", high: "330.71", low: "330.275", close: "330.67", volume: "1947" },
    { datetime: "2026-09-15 12:15:00", open: "330.1", high: "330.33", low: "330.02", close: "330.27", volume: "6084" },
    { datetime: "2026-09-15 12:10:00", open: "330.125", high: "330.43", low: "330.085", close: "330.13", volume: "13293" },
  ],
  status: "ok",
};

const SEARCH = {
  data: [
    { symbol: "AAPL", instrument_name: "Apple Inc.", exchange: "NASDAQ", instrument_type: "Common Stock", country: "United States", currency: "USD" },
    { symbol: "AAPL", instrument_name: "Apple Inc. CEDEAR", exchange: "BCBA", instrument_type: "Depositary Receipt", country: "Argentina", currency: "ARS" },
    { symbol: "AAPL", instrument_name: "Apple Inc.", exchange: "BVC", instrument_type: "Common Stock", country: "Colombia", currency: "COP" },
  ],
  status: "ok",
};

const ERROR = { code: 401, message: "The 'demo' API key is only used for initial familiarity.", status: "error" };

describe("mapQuote", () => {
  it("maps a real quote, converting string fields and percent", () => {
    const q = mapQuote(AAPL_QUOTE, "AAPL")!;
    expect(q.symbol).toBe("AAPL");
    expect(q.name).toBe("Apple Inc.");
    expect(q.price).toBe(330.67);
    expect(q.previousClose).toBeCloseTo(333.079987, 5);
    expect(q.dayChange).toBeCloseTo(-2.40999, 5);
    expect(q.dayChangePct).toBeCloseTo(-0.0072354, 6); // percent_change / 100
    expect(q.time).toBe(1789479000 * 1000);
  });

  it("returns null on an error object", () => {
    expect(mapQuote(ERROR, "AAPL")).toBeNull();
  });
});

describe("parseQuotesResponse", () => {
  it("handles a single-symbol (unkeyed) response", () => {
    const out = parseQuotesResponse(AAPL_QUOTE, ["AAPL"]);
    expect(Object.keys(out)).toEqual(["AAPL"]);
    expect(out.AAPL.price).toBe(330.67);
  });

  it("handles a batch response and skips per-symbol errors", () => {
    const batch = { AAPL: AAPL_QUOTE, MSFT: ERROR };
    const out = parseQuotesResponse(batch, ["AAPL", "MSFT"]);
    expect(out.AAPL).toBeDefined();
    expect(out.MSFT).toBeUndefined();
  });

  it("returns empty on a top-level error", () => {
    expect(parseQuotesResponse(ERROR, ["AAPL"])).toEqual({});
  });
});

describe("parseTimeSeriesResponse", () => {
  it("maps and reorders candles oldest-first", () => {
    const out = parseTimeSeriesResponse(TIME_SERIES_5MIN, ["AAPL"]);
    const candles = out.AAPL;
    expect(candles).toHaveLength(3);
    // Input is newest-first; output must be ascending by time.
    expect(candles[0].t).toBeLessThan(candles[1].t);
    expect(candles[1].t).toBeLessThan(candles[2].t);
    expect(candles[2].c).toBe(330.67); // most recent close last
  });

  it("returns an empty array for an errored symbol in a batch", () => {
    const out = parseTimeSeriesResponse({ AAPL: TIME_SERIES_5MIN, MSFT: ERROR }, ["AAPL", "MSFT"]);
    expect(out.AAPL).toHaveLength(3);
    expect(out.MSFT).toEqual([]);
  });
});

describe("parseSearchResponse", () => {
  it("dedupes by symbol", () => {
    const results = parseSearchResponse(SEARCH);
    expect(results).toHaveLength(1);
    expect(results[0].symbol).toBe("AAPL");
    expect(results[0].name).toBe("Apple Inc.");
  });
});

describe("rangeToInterval", () => {
  it("has a mapping for every range", () => {
    (Object.keys(RANGES) as RangeKey[]).forEach((key) => {
      const { interval, outputsize } = rangeToInterval(key);
      expect(interval).toBeTruthy();
      expect(outputsize).toBeGreaterThan(0);
    });
  });

  it("shares one download across the short intraday ranges", () => {
    const intervals = new Set((["5M", "10M", "30M", "1H"] as RangeKey[]).map((r) => rangeToInterval(r).interval));
    expect(intervals).toEqual(new Set(["1min"]));
    expect(rangeToInterval("1M").interval).toBe(rangeToInterval("1Y").interval);
  });
});

describe("sliceForRange", () => {
  const bar = (iso: string, c: number) => ({ t: Date.parse(iso + "Z"), o: c, h: c, l: c, c, v: 0 });

  it("keeps the newest N bars", () => {
    const base = Array.from({ length: 60 }, (_, i) => bar(`2026-10-06T13:${String(i).padStart(2, "0")}:00`, i));
    expect(sliceForRange(base, "5M").map((b) => b.c)).toEqual([55, 56, 57, 58, 59]);
    expect(sliceForRange(base, "1H")).toHaveLength(60);
  });

  it("limits 1D to the latest trading session (by New York date)", () => {
    // True UTC instants: 15:50 ET = 19:50Z; 9:30 ET = 13:30Z (EDT).
    const base = [
      bar("2026-10-05T19:50:00", 1),
      bar("2026-10-05T19:55:00", 2),
      bar("2026-10-06T13:30:00", 3),
      bar("2026-10-06T13:35:00", 4),
    ];
    expect(sliceForRange(base, "1D").map((b) => b.c)).toEqual([3, 4]);
  });

  it("handles an empty series", () => {
    expect(sliceForRange([], "1D")).toEqual([]);
  });

  it("parses Twelve Data's exchange wall-clock datetimes to true UTC", () => {
    const [k] = parseTimeSeriesResponse(
      { meta: { symbol: "AAPL", exchange_timezone: "America/New_York" }, values: [{ datetime: "2026-10-27 09:30:00", close: "1" }], status: "ok" },
      ["AAPL"],
    ).AAPL;
    expect(new Date(k.t).toISOString()).toBe("2026-10-27T13:30:00.000Z");
  });
});

describe("isTwelveError", () => {
  it("detects error payloads", () => {
    expect(isTwelveError(ERROR)).toBe(true);
    expect(isTwelveError(AAPL_QUOTE)).toBe(false);
  });
});
