import { NextResponse } from "next/server";
import { getAssistant } from "@/lib/assistant";
import { allowRequest } from "@/lib/assistant/rate-limit";
import { getProvider } from "@/lib/market";
import { getMarketSnapshot } from "@/lib/market/snapshot";
import type { AssistantContext, ChatMessage } from "@/lib/assistant/types";

export const dynamic = "force-dynamic";

const MAX_MESSAGES = 16;
const MAX_CONTENT = 4000;

function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

function parseMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    if ((m.role === "user" || m.role === "assistant") && typeof m.content === "string") {
      out.push({ role: m.role, content: m.content.slice(0, MAX_CONTENT) });
    }
  }
  return out.slice(-MAX_MESSAGES);
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const record = (body ?? {}) as Record<string, unknown>;
  const messages = parseMessages(record.messages);
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "No question to answer." }, { status: 400 });
  }
  const context: AssistantContext =
    record.context && typeof record.context === "object" ? (record.context as AssistantContext) : {};

  const assistant = getAssistant();

  // No key configured: return the friendly not-configured message (no rate limit,
  // no cost) so the UI can show the disabled state.
  if (!assistant.isConfigured) {
    return NextResponse.json({ reply: await assistant.chat(messages, context), configured: false });
  }

  if (!allowRequest(clientIp(req))) {
    return NextResponse.json(
      { error: "You're sending messages a little fast — give it a moment and try again." },
      { status: 429 },
    );
  }

  // Live index & sector quotes, built here (never taken from the browser).
  // Demo prices are fake, so the assistant only gets real ones.
  delete context.market;
  const provider = getProvider();
  if (provider.isLive) {
    const market = await getMarketSnapshot(provider);
    if (market) context.market = market;
  }

  try {
    const reply = await assistant.chat(messages, context);
    return NextResponse.json({ reply, configured: true });
  } catch (e) {
    console.error("assistant error:", e);
    return NextResponse.json({ error: "The assistant hit an error. Please try again." }, { status: 502 });
  }
}
