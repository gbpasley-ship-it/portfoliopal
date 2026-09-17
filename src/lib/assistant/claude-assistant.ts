import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { AssistantContext, AssistantEngine, ChatMessage } from "./types";
import { buildSystemPrompt } from "./prompt";

/** Default to Haiku 4.5 — fast and cheap, well suited to a plain-English explainer. */
const MODEL = process.env.PERCH_ASSISTANT_MODEL?.trim() || "claude-haiku-4-5";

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
}
