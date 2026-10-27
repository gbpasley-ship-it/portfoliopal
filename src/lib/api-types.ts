import type {
  Candle,
  CompanyProfile,
  EarningsEvent,
  NewsArticle,
  Quote,
  RangeKey,
  SymbolInfo,
} from "./market/types";

/** Shapes returned by the /api routes. Client-safe (no server-only imports). */

export interface QuotesResponse {
  quotes: Record<string, Quote>;
  live: boolean;
  provider: string;
  error?: string;
}

export interface CandlesResponse {
  range: RangeKey;
  candles: Record<string, Candle[]>;
  live: boolean;
  /** minutes these candles lag real time (e.g. 15 on Alpaca's free plan); 0/absent = live */
  delayMinutes?: number;
  error?: string;
}

export interface EarningsResponse {
  events: EarningsEvent[];
  live: boolean;
}

export interface NewsResponse {
  articles: NewsArticle[];
  live: boolean;
}

export interface ProfilesResponse {
  profiles: Record<string, CompanyProfile | null>;
  live: boolean;
}

export interface SearchResponse {
  results: SymbolInfo[];
}

export interface StatusResponse {
  provider: string;
  pricesLive: boolean;
  newsLive: boolean;
  demo: boolean;
  assistantConfigured: boolean;
}

export interface AssistantResponse {
  reply?: string;
  error?: string;
  configured?: boolean;
}
