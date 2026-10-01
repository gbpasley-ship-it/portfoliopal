import type { ExtractedHoldings } from "@/lib/portfolio/import";
import type { ImageInput } from "./extract";
import type { AssistantContext, AssistantEngine, ChatMessage } from "./types";

/**
 * Used when no ANTHROPIC_API_KEY is set. Keeps the whole feature working and
 * testable; the UI shows a clear "not turned on yet" state instead of erroring.
 */
export class NullAssistant implements AssistantEngine {
  readonly id = "null";
  readonly isConfigured = false;

  async chat(_messages: ChatMessage[], _context: AssistantContext): Promise<string> {
    void _messages;
    void _context;
    return "The AI assistant isn't turned on yet — an Anthropic API key needs to be added to enable it.";
  }

  async extractHoldings(_images: ImageInput[]): Promise<ExtractedHoldings> {
    void _images;
    throw new Error("Screenshot import needs the AI assistant, which isn't turned on.");
  }
}
