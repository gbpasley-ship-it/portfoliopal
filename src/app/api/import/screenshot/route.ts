import { NextResponse } from "next/server";
import { getAssistant } from "@/lib/assistant";
import { parseImageDataUrls } from "@/lib/assistant/extract";
import { allowRequest } from "@/lib/assistant/rate-limit";

export const dynamic = "force-dynamic";

function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/**
 * POST { images: string[] } (data URLs) → { positions, skipped, not_holdings }.
 * The images are forwarded to the LLM to read and are never stored. The client
 * turns the result into editable rows; nothing is saved until the user confirms.
 */
export async function POST(req: Request) {
  const assistant = getAssistant();
  if (!assistant.isConfigured) {
    return NextResponse.json(
      { error: "Screenshot import isn't turned on for this site yet. Try a CSV instead." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const images = parseImageDataUrls((body as Record<string, unknown> | null)?.images);
  if (typeof images === "string") {
    return NextResponse.json({ error: images }, { status: 400 });
  }

  if (!allowRequest(`import:${clientIp(req)}`)) {
    return NextResponse.json(
      { error: "Too many imports in a short time — give it a few minutes and try again." },
      { status: 429 },
    );
  }

  try {
    const result = await assistant.extractHoldings(images);
    return NextResponse.json(result);
  } catch (e) {
    console.error("screenshot import error:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Couldn't read that screenshot. Please try again, or use a CSV." },
      { status: 502 },
    );
  }
}
