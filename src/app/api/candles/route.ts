import { NextResponse } from "next/server";
import { getProvider } from "@/lib/market";
import { isRangeKey } from "@/lib/market/ranges";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const rangeParam = searchParams.get("range") ?? "1D";
  if (!isRangeKey(rangeParam)) {
    return NextResponse.json({ error: `Unknown range: ${rangeParam}` }, { status: 400 });
  }
  const symbols = (searchParams.get("symbols") ?? searchParams.get("symbol") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 50);

  const provider = getProvider();
  try {
    const candles = symbols.length ? await provider.getCandles(symbols, rangeParam, { signal: req.signal }) : {};
    const delayMinutes = provider.candleDelayMinutes?.(rangeParam) ?? 0;
    return NextResponse.json({ range: rangeParam, candles, live: provider.isLive, delayMinutes });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Failed to load candles";
    return NextResponse.json(
      { error: message, range: rangeParam, candles: {}, live: provider.isLive },
      { status: 502 },
    );
  }
}
