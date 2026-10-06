import { describe, expect, it } from "vitest";
import type { NewsArticle } from "@/lib/market/types";
import { companyNames, dedupeArticles, mentionedHoldings, mentionsCompany, storyKey } from "./match";

const story = (headline: string, summary = "") => ({ headline, summary });
const NVDA = { symbol: "NVDA", name: "NVIDIA Corp" };
const AAPL = { symbol: "AAPL", name: "Apple Inc" };

describe("companyNames", () => {
  it("strips legal suffixes and keeps a distinctive first word", () => {
    expect(companyNames(NVDA)).toEqual(["NVIDIA"]);
    expect(companyNames(AAPL)).toEqual(["Apple"]);
    expect(companyNames({ symbol: "MSFT", name: "Microsoft Corporation" })).toEqual(["Microsoft"]);
    expect(companyNames({ symbol: "GS", name: "Goldman Sachs Group Inc" })).toEqual(["Goldman Sachs", "Goldman"]);
  });

  it("doesn't use generic first words or ticker-only names", () => {
    expect(companyNames({ symbol: "AMD", name: "Advanced Micro Devices Inc" })).toEqual(["Advanced Micro Devices"]);
    expect(companyNames({ symbol: "SPY", name: "SPY" })).toEqual([]);
  });

  it("adds well-known aliases", () => {
    expect(companyNames({ symbol: "GOOGL", name: "Alphabet Inc Class A" })).toEqual(expect.arrayContaining(["Google", "Alphabet"]));
  });
});

describe("mentionsCompany", () => {
  // Real Finnhub headlines tagged to NVDA on 2026-10-06.
  it("keeps stories that name the company", () => {
    expect(mentionsCompany(story("Nvidia Is Now Worth More Than META , AMZN  and AMD — Combined!"), NVDA)).toBe(true);
    expect(mentionsCompany(story("Not Nvidia. Not Micron. If I Could Buy and Hold Only 1 AI Chip Stock"), NVDA)).toBe(true);
    expect(mentionsCompany(story("Chip rally", "NVIDIA (NASDAQ:NVDA) carried a market value of $5.8 trillion"), NVDA)).toBe(true);
    expect(mentionsCompany(story("Apple's App Store Growth Rebounds in September"), AAPL)).toBe(true);
  });

  it("drops stories that only carry the tag", () => {
    expect(mentionsCompany(story("1 Great Sign for Rivian Investors", "Rivian is improving gross margins."), NVDA)).toBe(false);
    expect(mentionsCompany(story("Energy Transfer Just Agreed to Buy Vaquero Midstream for $2.6 Billion."), NVDA)).toBe(false);
    expect(mentionsCompany(story("Why this chart making the rounds on X is a bad omen for stocks"), AAPL)).toBe(false);
  });

  it("requires a proper noun for names", () => {
    expect(mentionsCompany(story("An apple a day: snack stocks rally"), AAPL)).toBe(false);
  });

  it("doesn't treat word-like tickers as mentions unless written as tickers", () => {
    const ON = { symbol: "ON", name: "ON Semiconductor Corp" };
    expect(mentionsCompany(story("Investors turn ON the risk again"), { symbol: "ON" })).toBe(false);
    expect(mentionsCompany(story("Chipmakers rise; $ON leads"), { symbol: "ON" })).toBe(true);
    expect(mentionsCompany(story("ON Semiconductor beats estimates"), ON)).toBe(true);
  });

  it("matches bare tickers case-sensitively and as whole words", () => {
    expect(mentionsCompany(story("AMD jumps after earnings"), { symbol: "AMD" })).toBe(true);
    expect(mentionsCompany(story("Amd jumps"), { symbol: "AMD" })).toBe(false);
    expect(mentionsCompany(story("AMDX surges"), { symbol: "AMD" })).toBe(false);
  });
});

describe("mentionedHoldings", () => {
  it("lists every holding a story names", () => {
    const holdings = [NVDA, AAPL, { symbol: "META", name: "Meta Platforms Inc" }, { symbol: "AMD", name: "Advanced Micro Devices Inc" }];
    expect(mentionedHoldings(story("Nvidia Is Now Worth More Than META , AMZN  and AMD — Combined!"), holdings)).toEqual([
      "NVDA",
      "META",
      "AMD",
    ]);
    expect(mentionedHoldings(story("Fed holds rates steady"), holdings)).toEqual([]);
  });
});

describe("dedupeArticles", () => {
  const art = (id: string, headline: string, symbol: string | undefined, publishedAt: number): NewsArticle => ({
    id, headline, symbol, summary: "", source: "Yahoo", url: "#", publishedAt, sentiment: "neutral", category: "company",
  });

  it("merges the same story tagged to several tickers", () => {
    const out = dedupeArticles([
      art("1", "Why this chart is a bad omen for stocks", "AAPL", 100),
      art("2", "Nvidia hits record", "NVDA", 90),
      art("3", "Why this chart is a bad omen for stocks", "NVDA", 100),
    ]);
    expect(out.map((a) => a.headline)).toEqual(["Why this chart is a bad omen for stocks", "Nvidia hits record"]);
    expect(out[0].symbols).toEqual(["AAPL", "NVDA"]);
  });

  it("treats syndicated copies with a source suffix as the same story", () => {
    expect(storyKey("Oil slips as supply eases - Reuters")).toBe(storyKey("Oil slips as supply eases"));
    const out = dedupeArticles([art("1", "Oil slips as supply eases - Reuters", undefined, 50), art("2", "Oil slips as supply eases", undefined, 60)]);
    expect(out).toHaveLength(1);
    expect(out[0].publishedAt).toBe(60);
  });
});
