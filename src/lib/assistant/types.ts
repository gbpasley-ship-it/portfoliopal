/** Types for the AI assistant seam. Kept vendor-agnostic like the market layer. */
import type { ExtractedHoldings } from "@/lib/portfolio/import";
import type { ImageInput } from "./extract";
import type { MarketSnapshot } from "@/lib/market/snapshot";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Compact, privacy-conscious snapshot of the user's book sent with a chat. */
export interface PortfolioContext {
  totalValue?: number;
  dayChangePct?: number;
  totalReturnPct?: number;
  demo?: boolean;
  holdings: {
    symbol: string;
    name?: string;
    weightPct?: number;
    dayChangePct?: number;
    unrealizedPLPct?: number;
  }[];
}

/** A news article the user asked the assistant to explain. */
export interface ArticleContext {
  headline: string;
  summary: string;
  source: string;
  symbol?: string;
  sentiment?: string;
}

export interface AssistantContext {
  portfolio?: PortfolioContext;
  article?: ArticleContext;
  marketHeadlines?: string[];
  /** live index & sector quotes — set by the SERVER only (the route drops any client copy) */
  market?: MarketSnapshot;
}

/**
 * The seam for the AI assistant. A Claude-backed implementation ships now; the
 * rule (as with market data) is that nothing outside `src/lib/assistant/**`
 * talks to the LLM vendor directly. The key stays server-side.
 */
export interface AssistantEngine {
  readonly id: string;
  readonly isConfigured: boolean;
  chat(messages: ChatMessage[], context: AssistantContext): Promise<string>;
  /** Reads positions off brokerage screenshots (holdings import). */
  extractHoldings(images: ImageInput[]): Promise<ExtractedHoldings>;
}
