import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import type { EarningsEvent } from "@/lib/market/types";

export const dynamic = "force-dynamic";

/**
 * GET /api/earnings?symbols=AAPL,NVDA → upcoming + recently reported earnings
 * for those symbols (past ~month through the next ~3 months). One cached
 * vendor call per symbol; a symbol that fails just contributes nothing.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbols = (searchParams.get("symbols") ?? searchParams.get("symbol") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);
  const provider = getProvider();
  const groups = await Promise.all(symbols.map((s) => provider.getEarnings(s).catch((): EarningsEvent[] => [])));
  return NextResponse.json({ events: groups.flat(), live: provider.newsLive });
}
