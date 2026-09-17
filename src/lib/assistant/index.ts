import "server-only";
import type { AssistantEngine } from "./types";
import { ClaudeAssistant } from "./claude-assistant";
import { NullAssistant } from "./null-assistant";

/**
 * Assistant factory — the ONLY place the LLM vendor is chosen. If
 * `ANTHROPIC_API_KEY` is set (server-side only), the assistant is Claude-backed;
 * otherwise it's the NullAssistant and the UI shows a "not turned on" state.
 */
let cached: AssistantEngine | null = null;

export function getAssistant(): AssistantEngine {
  if (cached) return cached;
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  cached = key ? new ClaudeAssistant(key) : new NullAssistant();
  return cached;
}

export type { AssistantEngine } from "./types";
