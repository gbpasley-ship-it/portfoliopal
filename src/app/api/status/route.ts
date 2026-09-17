import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import { getAssistant } from "@/lib/assistant";

export const dynamic = "force-dynamic";

export async function GET() {
  const provider = getProvider();
  return NextResponse.json({
    provider: provider.id,
    pricesLive: provider.isLive,
    newsLive: provider.newsLive,
    demo: !provider.isLive,
    assistantConfigured: getAssistant().isConfigured,
  });
}
