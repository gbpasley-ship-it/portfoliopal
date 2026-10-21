/** Core market-data types. These are provider-agnostic on purpose. */

export type RangeKey =
  | "5M"
  | "10M"
  | "30M"
  | "1H"
  | "4H"
  | "1D"
  | "1W"
  | "1M"
  | "1Y"
  | "MAX";

export interface Quote {
  symbol: string;
  /** company/instrument name when the provider returns one with the quote */
  name?: string;
  price: number;
  previousClose: number;
  /** price - previousClose, per share */
  dayChange: number;
  /** fraction, e.g. 0.0123 = +1.23% */
  dayChangePct: number;
  currency: string;
  /** ms epoch of the quote */
  time: number;
}

export interface Candle {
  /** ms epoch of the bar close */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export type NewsSentiment = "positive" | "neutral" | "negative";

export interface NewsArticle {
  id: string;
  /** undefined for market-wide news */
  symbol?: string;
  /** every requested ticker this story concerns (set when duplicates are merged) */
  symbols?: string[];
  headline: string;
  summary: string;
  /** 2-3 short scannable takeaways so a reader can grasp the story fast */
  bullets?: string[];
  source: string;
  url: string;
  /** ms epoch */
  publishedAt: number;
  sentiment: NewsSentiment;
  category: string;
}

export interface SymbolInfo {
  symbol: string;
  name: string;
  sector?: string;
  exchange?: string;
}

/** One scheduled or reported earnings release. */
export interface EarningsEvent {
  symbol: string;
  /** exchange calendar date, "YYYY-MM-DD" */
  date: string;
  /** when on that day: before market open, after close, during market hours, or unknown */
  hour: "bmo" | "amc" | "dmh" | "";
  /** analyst consensus EPS estimate, when the vendor provides one */
  epsEstimate?: number;
  /** reported EPS (only after the release) */
  epsActual?: number;
  revenueEstimate?: number;
  revenueActual?: number;
  /** fiscal quarter/year the release covers */
  quarter?: number;
  year?: number;
}

export interface CompanyProfile extends SymbolInfo {
  /** ms epoch of the next scheduled earnings report, if known */
  nextEarnings?: number;
}
