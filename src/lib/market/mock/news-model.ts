import { hashStr, mulberry32, pick } from "./random";
import { getSymbolInfo } from "./universe";
import type { NewsArticle, NewsSentiment } from "../types";

/**
 * Deterministic, intentionally GENERIC demo news. Headlines are market-
 * commentary phrasings (not fabricated specific events) so nothing here reads
 * as a real, attributable report. The whole app is badged "Demo data" until a
 * real news provider is connected behind MarketDataProvider.
 */

const SOURCES = [
  "Reuters",
  "Bloomberg",
  "CNBC",
  "The Wall Street Journal",
  "Associated Press",
  "Financial Times",
  "Barron's",
  "MarketWatch",
];

const SOURCE_HOMEPAGES: Record<string, string> = {
  Reuters: "https://www.reuters.com/markets/",
  Bloomberg: "https://www.bloomberg.com/markets",
  CNBC: "https://www.cnbc.com/markets/",
  "The Wall Street Journal": "https://www.wsj.com/market-data",
  "Associated Press": "https://apnews.com/hub/financial-markets",
  "Financial Times": "https://www.ft.com/markets",
  "Barron's": "https://www.barrons.com/market-data",
  MarketWatch: "https://www.marketwatch.com/markets",
};

interface Template {
  category: string;
  sentiment: NewsSentiment;
  headline: (name: string, symbol: string) => string;
  summary: (name: string) => string;
  bullets: (name: string, symbol: string) => string[];
}

const COMPANY_TEMPLATES: Template[] = [
  {
    category: "earnings",
    sentiment: "positive",
    headline: (n) => `${n} draws upbeat expectations ahead of its next earnings report`,
    summary: (n) => `Commentators expect margin trends and guidance to be the focus when ${n} next reports.`,
    bullets: (n, s) => [
      `${s} reports earnings soon`,
      "Mood heading in leans positive",
      "Watch revenue growth and guidance",
    ],
  },
  {
    category: "earnings",
    sentiment: "negative",
    headline: (n) => `Investors weigh cautious setup into ${n}'s upcoming earnings`,
    summary: (n) => `Some analysts flag a high bar for ${n} into the print, citing recent share strength.`,
    bullets: (n, s) => [
      `${s} reports earnings soon`,
      "Expectations look cautious",
      "Recent share gains raise the bar",
    ],
  },
  {
    category: "analyst",
    sentiment: "positive",
    headline: (n, s) => `Analysts nudge price targets higher on ${s} as demand outlook firms`,
    summary: (n) => `A handful of desks reiterated constructive views on ${n}, citing the demand backdrop.`,
    bullets: () => [
      "Analysts raised price targets",
      "Cited a stronger demand outlook",
      "A constructive signal, not a promise",
    ],
  },
  {
    category: "analyst",
    sentiment: "negative",
    headline: (n, s) => `${s} slips as one desk trims its rating on valuation`,
    summary: (n) => `A single downgrade put ${n} in focus, though other analysts kept prior ratings.`,
    bullets: () => [
      "One analyst downgraded the stock",
      "Reason cited: valuation",
      "Other analysts kept prior ratings",
    ],
  },
  {
    category: "product",
    sentiment: "positive",
    headline: (n) => `${n} highlights product roadmap that analysts call encouraging`,
    summary: (n) => `${n} outlined upcoming releases; reaction centered on the pace of the roadmap.`,
    bullets: (n) => [
      `${n} outlined its product roadmap`,
      "Analysts liked the pace",
      "Could support future growth",
    ],
  },
  {
    category: "markets",
    sentiment: "neutral",
    headline: (n, s) => `${s} in focus as sector rotation shifts trading flows`,
    summary: (n) => `${n} moved with its sector as investors rotated positioning during the session.`,
    bullets: (n, s) => [
      `${s} moved with its sector`,
      "Investors shifting positioning",
      "Not company-specific news",
    ],
  },
  {
    category: "markets",
    sentiment: "neutral",
    headline: (n, s) => `Options activity picks up in ${s} ahead of a busy data week`,
    summary: (n) => `Traders noted elevated activity in ${n} contracts as a data-heavy week approaches.`,
    bullets: (n, s) => [
      `Heavier options trading in ${s}`,
      "Often signals expected volatility",
      "A data-heavy week ahead",
    ],
  },
  {
    category: "guidance",
    sentiment: "negative",
    headline: (n) => `${n} shares pressured as macro concerns cloud the near-term view`,
    summary: (n) => `Broader macro worries weighed on ${n}, with investors watching upcoming data.`,
    bullets: (n) => [
      `Market-wide worries weighed on ${n}`,
      "Not about the company itself",
      "Watch upcoming economic data",
    ],
  },
];

interface MarketTemplate {
  category: string;
  sentiment: NewsSentiment;
  headline: string;
  summary: string;
  bullets: string[];
}

const MARKET_TEMPLATES: MarketTemplate[] = [
  {
    category: "macro",
    sentiment: "neutral",
    headline: "Stocks steady as investors await the next read on inflation",
    summary: "Major indexes held near recent levels ahead of key inflation data later in the week.",
    bullets: ["Market holding near recent levels", "Waiting on key inflation data", "A low-drama session"],
  },
  {
    category: "rates",
    sentiment: "neutral",
    headline: "Treasury yields drift as traders parse the Fed's next move",
    summary: "Bond markets were little changed as investors weighed the path of interest rates.",
    bullets: [
      "Bond yields little changed",
      "Traders weighing the Fed's next move",
      "Rates affect borrowing costs and stocks",
    ],
  },
  {
    category: "macro",
    sentiment: "positive",
    headline: "Equities advance as megacap tech leads a broad rally",
    summary: "A rally in large-cap technology names lifted the major benchmarks during the session.",
    bullets: ["The market rose broadly", "Big tech led the gains", "Risk appetite improved"],
  },
  {
    category: "macro",
    sentiment: "negative",
    headline: "Markets pull back as risk appetite cools into month-end",
    summary: "Stocks eased as investors trimmed risk ahead of a busy stretch of economic data.",
    bullets: ["Stocks eased lower", "Investors trimming risk", "Ahead of a busy data stretch"],
  },
  {
    category: "energy",
    sentiment: "neutral",
    headline: "Oil prices swing as supply headlines drive volatility",
    summary: "Crude moved on shifting supply expectations, keeping energy shares in focus.",
    bullets: ["Oil prices moved on supply news", "Energy shares in focus", "Volatility, not a clear trend"],
  },
  {
    category: "earnings",
    sentiment: "neutral",
    headline: "Earnings season shifts the spotlight back to company fundamentals",
    summary: "A heavy slate of corporate results has investors focused on margins and guidance.",
    bullets: [
      "Companies reporting quarterly results",
      "Focus on margins and guidance",
      "Fundamentals over macro right now",
    ],
  },
  {
    category: "rates",
    sentiment: "positive",
    headline: "Softer data revives hopes for an easier policy path",
    summary: "Cooler economic figures rekindled expectations for a friendlier rate backdrop.",
    bullets: ["Cooler economic data", "Raises hopes for lower rates", "Generally supportive for stocks"],
  },
  {
    category: "macro",
    sentiment: "neutral",
    headline: "Global markets mixed as investors watch currency moves",
    summary: "Overseas markets were mixed, with currency swings shaping cross-border flows.",
    bullets: ["Overseas markets mixed", "Currency swings in focus", "Affects cross-border trade and profits"],
  },
];

function sourceUrl(source: string): string {
  return SOURCE_HOMEPAGES[source] ?? "https://www.reuters.com/markets/";
}

export function companyNews(symbol: string, limit = 8, now = Date.now()): NewsArticle[] {
  const info = getSymbolInfo(symbol);
  const items: NewsArticle[] = [];
  for (let i = 0; i < limit; i++) {
    const key = `${symbol}|news|${i}`;
    const r = mulberry32(hashStr(key));
    const template = COMPANY_TEMPLATES[Math.floor(r() * COMPANY_TEMPLATES.length)];
    const source = pick(key + "|src", SOURCES);
    // Spread items over the past ~6 days, newest first.
    const hoursAgo = Math.floor(i * 14 + r() * 10);
    const publishedAt = now - hoursAgo * 60 * 60 * 1000;
    items.push({
      id: `${symbol}-${i}`,
      symbol: info.symbol,
      headline: template.headline(info.name, info.symbol),
      summary: template.summary(info.name),
      bullets: template.bullets(info.name, info.symbol),
      source,
      url: sourceUrl(source),
      publishedAt,
      sentiment: template.sentiment,
      category: template.category,
    });
  }
  return items.sort((a, b) => b.publishedAt - a.publishedAt);
}

export function marketNews(limit = 10, now = Date.now()): NewsArticle[] {
  const items: NewsArticle[] = [];
  for (let i = 0; i < limit; i++) {
    const key = `market|news|${i}`;
    const r = mulberry32(hashStr(key));
    const template = MARKET_TEMPLATES[Math.floor(r() * MARKET_TEMPLATES.length)];
    const source = pick(key + "|src", SOURCES);
    const hoursAgo = Math.floor(i * 5 + r() * 4);
    const publishedAt = now - hoursAgo * 60 * 60 * 1000;
    items.push({
      id: `market-${i}`,
      headline: template.headline,
      summary: template.summary,
      bullets: template.bullets,
      source,
      url: sourceUrl(source),
      publishedAt,
      sentiment: template.sentiment,
      category: template.category,
    });
  }
  return items.sort((a, b) => b.publishedAt - a.publishedAt);
}
