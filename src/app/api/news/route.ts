import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import type { NewsArticle } from "@/lib/market/types";
import { dedupeArticles, mentionsCompany } from "@/lib/news/match";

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
    articles = dedupeArticles(await provider.getMarketNews({ limit })).slice(0, limit);
  } else {
    // Live feeds tag loosely related stories to a ticker, so over-fetch, keep
    // only stories that actually name the company, then merge duplicates
    // (the same story tagged to several of your holdings becomes one card).
    // Demo news is generated per company, so it skips the filter.
    const perSymbol = symbols.length === 1 ? limit : Math.max(3, Math.ceil(limit / symbols.length));
    const fetchPer = provider.newsLive ? Math.min(perSymbol * 3, 40) : perSymbol;
    const groups = await Promise.all(
      symbols.map(async (sym) => {
        const [news, profile] = await Promise.all([
          provider.getCompanyNews(sym, { limit: fetchPer }),
          provider.newsLive ? provider.getProfile(sym).catch(() => null) : Promise.resolve(null),
        ]);
        const ref = { symbol: sym, name: profile?.name };
        const relevant = provider.newsLive ? news.filter((a) => mentionsCompany(a, ref)) : news;
        return relevant.slice(0, perSymbol);
      }),
    );
    articles = dedupeArticles(groups.flat().sort((a, b) => b.publishedAt - a.publishedAt)).slice(0, limit);
  }

  return NextResponse.json({ articles, live: provider.newsLive });
}
