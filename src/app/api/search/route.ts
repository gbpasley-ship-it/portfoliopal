import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const provider = getProvider();
  if (!q) return NextResponse.json({ results: [] });
  const results = await provider.searchSymbols(q);
  return NextResponse.json({ results });
}
