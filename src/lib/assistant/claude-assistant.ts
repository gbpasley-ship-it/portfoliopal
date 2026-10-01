import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { ExtractedHoldings } from "@/lib/portfolio/import";
import type { AssistantContext, AssistantEngine, ChatMessage } from "./types";
import { buildSystemPrompt } from "./prompt";
import {
  EXTRACT_SCHEMA,
  EXTRACT_SYSTEM_PROMPT,
  EXTRACT_USER_PROMPT,
  parseExtraction,
  type ImageInput,
} from "./extract";

/** Default to Haiku 4.5 — fast and cheap, well suited to a plain-English explainer. */
const MODEL = process.env.PERCH_ASSISTANT_MODEL?.trim() || "claude-haiku-4-5";
/**
 * Screenshot import reads numbers that become the user's cost basis, so it uses
 * the strongest vision model (Opus 5.5). One import is a couple of cents.
 */
const IMPORT_MODEL = process.env.PERCH_IMPORT_MODEL?.trim() || "claude-opus-5-5";

export class ClaudeAssistant implements AssistantEngine {
  readonly id = "claude";
  readonly isConfigured = true;
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async chat(messages: ChatMessage[], context: AssistantContext): Promise<string> {
    const response = await this.client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: buildSystemPrompt(context),
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    });

    const text = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();

    return text || "I couldn't put together a response just then — mind trying again?";
  }

  async extractHoldings(images: ImageInput[]): Promise<ExtractedHoldings> {
    const response = await this.client.beta.messages.create(
      {
        model: IMPORT_MODEL,
        max_tokens: 16000,
        // Transcription, not reasoning: low effort keeps it quick and cheap.
        output_config: { effort: "low", format: { type: "json_schema", schema: EXTRACT_SCHEMA } },
        // If a safety classifier declines, the API retries on a fallback model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: EXTRACT_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              ...images.map((img) => ({
                type: "image" as const,
                source: { type: "base64" as const, media_type: img.mediaType, data: img.data },
              })),
              { type: "text" as const, text: EXTRACT_USER_PROMPT },
            ],
          },
        ],
      },
      { timeout: 120_000 },
    );

    if (response.stop_reason === "refusal") {
      throw new Error("The screenshot couldn't be read.");
    }
    if (response.stop_reason === "max_tokens") {
      throw new Error("Too many positions to read at once — try fewer screenshots.");
    }
    const text = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    return parseExtraction(JSON.parse(text));
  }
}
