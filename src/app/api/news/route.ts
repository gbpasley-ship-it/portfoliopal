import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import type { NewsArticle } from "@/lib/market/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const scope = searchParams.get("scope");
  const limit = Math.min(Number(searchParams.get("limit")) || 12, 40);
  const provider = getProvider();

  const symbols = (searchParams.get("symbols") ?? searchParams.get("symbol") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 25);

  let articles: NewsArticle[];
  if (scope === "market" || symbols.length === 0) {
    articles = await provider.getMarketNews({ limit });
  } else if (symbols.length === 1) {
    articles = await provider.getCompanyNews(symbols[0], { limit });
  } else {
    const perSymbol = Math.max(3, Math.ceil(limit / symbols.length));
    const groups = await Promise.all(
      symbols.map((s) => provider.getCompanyNews(s, { limit: perSymbol })),
    );
    articles = groups.flat().sort((a, b) => b.publishedAt - a.publishedAt).slice(0, limit);
  }

  return NextResponse.json({ articles, live: provider.newsLive });
}
