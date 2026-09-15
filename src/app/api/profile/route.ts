import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import type { CompanyProfile } from "@/lib/market/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const symbols = (searchParams.get("symbols") ?? searchParams.get("symbol") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);

  const provider = getProvider();
  const profiles: Record<string, CompanyProfile | null> = {};
  await Promise.all(
    symbols.map(async (sym) => {
      profiles[sym] = await provider.getProfile(sym);
    }),
  );

  return NextResponse.json({ profiles, live: provider.isLive });
}
