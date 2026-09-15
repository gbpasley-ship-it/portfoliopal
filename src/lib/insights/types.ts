import type { CompanyProfile, NewsArticle } from "../market/types";
import type { PortfolioSummary, Position } from "../portfolio/types";

export type InsightLevel = "positive" | "watch" | "risk" | "info";

export interface Insight {
  id: string;
  level: InsightLevel;
  title: string;
  detail: string;
  symbol?: string;
  tags: string[];
}

export interface InsightContext {
  positions: Position[];
  summary: PortfolioSummary;
  profiles: Record<string, CompanyProfile | null>;
  newsBySymbol?: Record<string, NewsArticle[]>;
  now: number;
}

/**
 * The seam for the "what should I do" engine. The rule-based implementation
 * ships today; a Claude-backed implementation can drop in behind this same
 * interface later without touching any UI. Output is always framed as
 * considerations, never advice (see NOT_ADVICE).
 */
export interface InsightEngine {
  readonly id: string;
  generate(ctx: InsightContext): Insight[];
}
