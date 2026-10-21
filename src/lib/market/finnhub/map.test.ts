import { describe, expect, it } from "vitest";
import {
  isFinanceStory,
  keywordSentiment,
  mapNews,
  mapProfile,
  mapQuote,
  mapSearch,
  mapEarnings,
  nextEarningsFrom,
} from "./map";

describe("mapQuote", () => {
  it("maps a real Finnhub quote", () => {
    const q = mapQuote(
      { c: 261.74, d: 2.03, dp: 0.7817, h: 263.31, l: 260.68, o: 261.07, pc: 259.71, t: 1582641000 },
      "AAPL",
      "Apple Inc",
    )!;
    expect(q.symbol).toBe("AAPL");
    expect(q.name).toBe("Apple Inc");
    expect(q.price).toBe(261.74);
    expect(q.previousClose).toBe(259.71);
    expect(q.dayChange).toBe(2.03);
    expect(q.dayChangePct).toBeCloseTo(0.007817, 6); // dp / 100
    expect(q.time).toBe(1582641000 * 1000);
  });

  it("returns null when current price is 0 (invalid symbol / no data)", () => {
    expect(mapQuote({ c: 0, d: null, dp: null, pc: 0, t: 0 }, "ZZZZ")).toBeNull();
  });
});

describe("mapNews", () => {
  const raw = [
    { id: 1, datetime: 1000, headline: "Stocks rally as tech surges", summary: "Gains across the board.", source: "Reuters", url: "https://r.com/1", related: "AAPL" },
    { id: 2, datetime: 3000, headline: "Shares tumble on weak guidance", summary: "A drop after the report.", source: "CNBC", url: "https://c.com/2", related: "AAPL" },
    { id: 3, datetime: 2000, headline: "Company holds steady", summary: "", source: "AP", url: "https://ap.com/3" },
    { headline: "", datetime: 5000 }, // no headline -> dropped
  ];

  it("maps, sorts newest-first, and limits", () => {
    const items = mapNews(raw, "AAPL", 2);
    expect(items).toHaveLength(2);
    expect(items[0].headline).toBe("Shares tumble on weak guidance"); // datetime 3000 newest
    expect(items[0].publishedAt).toBe(3000 * 1000);
    expect(items[0].symbol).toBe("AAPL");
  });

  it("derives a keyword sentiment", () => {
    const items = mapNews(raw, "AAPL", 10);
    const rally = items.find((i) => i.headline.includes("rally"))!;
    const tumble = items.find((i) => i.headline.includes("tumble"))!;
    expect(rally.sentiment).toBe("positive");
    expect(tumble.sentiment).toBe("negative");
  });
});

describe("mapSearch", () => {
  it("keeps plain stock symbols and dedupes", () => {
    const results = mapSearch({
      count: 3,
      result: [
        { description: "APPLE INC", displaySymbol: "AAPL", symbol: "AAPL", type: "Common Stock" },
        { description: "APPLE INC dup", displaySymbol: "AAPL", symbol: "AAPL", type: "Common Stock" },
        { description: "APPLE OPTION", displaySymbol: "AAPL 250101C", symbol: "AAPL.OPT", type: "Common Stock" },
      ],
    });
    expect(results).toHaveLength(1);
    expect(results[0].symbol).toBe("AAPL");
    expect(results[0].name).toBe("APPLE INC");
  });
});

describe("mapProfile + nextEarningsFrom", () => {
  it("maps name and sector", () => {
    const p = mapProfile({ name: "Apple Inc", finnhubIndustry: "Technology", exchange: "NASDAQ" }, "AAPL");
    expect(p.name).toBe("Apple Inc");
    expect(p.sector).toBe("Technology");
  });

  it("picks the next future earnings date", () => {
    const now = Date.parse("2026-09-22T12:00:00Z");
    const ms = nextEarningsFrom(
      { earningsCalendar: [{ date: "2026-01-30" }, { date: "2026-10-30" }, { date: "2027-01-30" }] },
      now,
    );
    expect(ms).toBe(Date.parse("2026-10-30T16:30:00Z"));
  });

  it("returns undefined when no upcoming earnings", () => {
    const now = Date.parse("2026-09-22T12:00:00Z");
    expect(nextEarningsFrom({ earningsCalendar: [{ date: "2020-01-01" }] }, now)).toBeUndefined();
  });
});

describe("keywordSentiment", () => {
  it("classifies obvious cases and defaults to neutral", () => {
    expect(keywordSentiment("shares surge to record high")).toBe("positive");
    expect(keywordSentiment("stock plunges on downgrade")).toBe("negative");
    expect(keywordSentiment("company to host investor day")).toBe("neutral");
  });
});

describe("isFinanceStory", () => {
  // Real headlines from Finnhub's general feed (2026-10-06).
  it.each([
    "What's behind an 'explosion of buying' Tuesday, including the rally in GE Vernova",
    "Nigeria's Dangote refinery targets 10 million retail investors for planned IPO, CEO says - Reuters",
    "Marvell stock surges after company raises 2028 revenue outlook to $20 billion",
    "Oil jumps as Iran tensions rattle supply outlook",
    "Fed's Powell signals patience on rate cuts",
    "S&P 500 closes at record as tech leads",
  ])("keeps market news: %s", (h) => {
    expect(isFinanceStory(h)).toBe(true);
  });

  it.each([
    "Californians blast Trump remark that Iran could 'take out' Los Angeles, San Diego - Reuters",
    "UK police make further arrest over suspected Fairford airbase plot - Reuters",
    "British Airways plans record 106-seat business class on Airbus A380 jumbo jets",
    "Iran drone plot fears led US to remove bombers from UK base, US officials say - Reuters",
  ])("drops non-market stories: %s", (h) => {
    expect(isFinanceStory(h)).toBe(false);
  });

  it("can qualify a story from its summary", () => {
    expect(isFinanceStory("Airline unveils new cabins", "Shares rose 3% after the announcement.")).toBe(true);
  });

  it("matches whole words only", () => {
    expect(isFinanceStory("Second suspect detained in Downtown oiled-floor case")).toBe(false);
  });
});

describe("mapEarnings", () => {
  it("maps calendar rows, keeps unknown numbers undefined, sorts by date", () => {
    const ev = mapEarnings(
      {
        earningsCalendar: [
          { date: "2026-10-29", hour: "amc", epsEstimate: 1.62, epsActual: null, revenueEstimate: 1.2e11, quarter: 4, year: 2026, symbol: "AAPL" },
          { date: "2026-07-30", hour: "amc", epsEstimate: 1.43, epsActual: 1.57, revenueActual: 9.4e10, quarter: 3, year: 2026, symbol: "AAPL" },
          { date: "2026-10-29", hour: "amc", symbol: "AAPL" }, // duplicate date
          { date: "2026-11-05", hour: "bmo", symbol: "MSFT" }, // other symbol
          { date: "soon", symbol: "AAPL" },
        ],
      },
      "aapl",
    );
    expect(ev).toEqual([
      { symbol: "AAPL", date: "2026-07-30", hour: "amc", epsEstimate: 1.43, epsActual: 1.57, revenueEstimate: undefined, revenueActual: 9.4e10, quarter: 3, year: 2026 },
      { symbol: "AAPL", date: "2026-10-29", hour: "amc", epsEstimate: 1.62, epsActual: undefined, revenueEstimate: 1.2e11, revenueActual: undefined, quarter: 4, year: 2026 },
    ]);
  });

  it("treats odd hour values as unknown and survives bad payloads", () => {
    expect(mapEarnings({ earningsCalendar: [{ date: "2026-10-29", hour: "xyz" }] }, "A")[0].hour).toBe("");
    expect(mapEarnings(null, "A")).toEqual([]);
    expect(mapEarnings({}, "A")).toEqual([]);
  });
});
