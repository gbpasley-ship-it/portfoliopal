import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";

export const dynamic = "force-dynamic";

function parseSymbols(url: string): string[] {
  const { searchParams } = new URL(url);
  const raw = searchParams.get("symbols") ?? searchParams.get("symbol") ?? "";
  return raw
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);
}

export async function GET(req: Request) {
  const symbols = parseSymbols(req.url);
  const provider = getProvider();
  if (symbols.length === 0) {
    return NextResponse.json({ quotes: {}, live: provider.isLive, provider: provider.id });
  }
  try {
    const quotes = await provider.getQuotes(symbols);
    return NextResponse.json({ quotes, live: provider.isLive, provider: provider.id });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load quotes";
    return NextResponse.json(
      { error: message, quotes: {}, live: provider.isLive, provider: provider.id },
      { status: 502 },
    );
  }
}
