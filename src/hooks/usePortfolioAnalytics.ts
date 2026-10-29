"use client";

import { useEffect, useMemo } from "react";
import { useJson } from "@/hooks/useJson";
import { useCandles } from "@/hooks/useCandles";
import { instrumentKind, isPriceable } from "@/lib/market/instruments";
import type { ProfilesResponse, QuotesResponse } from "@/lib/api-types";
import { aggregatePositions, sharesBySymbol, uniqueSymbols } from "@/lib/portfolio/math";
import { BENCHMARK, analyzePortfolio, type PortfolioAnalytics } from "@/lib/portfolio/analytics";
import type { Holding } from "@/lib/portfolio/types";

export interface AnalyticsState {
  analytics: PortfolioAnalytics | null;
  /** holdings (and benchmark) whose year of history hasn't loaded yet */
  pendingHistory: string[];
  /** count of priced holdings the analysis covers */
  covered: number;
  loading: boolean;
}

/**
 * Loads what the analytics need — live quotes (weights), profiles (sectors) and
 * a year of daily candles for every holding plus the S&P 500 benchmark — and
 * runs the pure analysis. Daily candles are cached for hours server-side, so
 * this is cheap after the first load; while the free-tier rate limit is still
 * delivering them, it retries every 15s and reports what's pending.
 * The home summary card defers the history (`historyEnabled: false`) until the
 * main chart has loaded, so the two don't split the same per-minute budget.
 */
export function usePortfolioAnalytics(
  holdings: Holding[],
  /** false = don't fetch the year of history yet (lets the home chart load first) */
  { historyEnabled = true }: { historyEnabled?: boolean } = {},
): AnalyticsState {
  // Cash has no price history (and no risk); crypto / non-US listings have no source yet.
  const symbols = useMemo(
    () => uniqueSymbols(holdings).filter((s) => isPriceable(s) && instrumentKind(s) !== "cash").sort(),
    [holdings],
  );
  const q = symbols.join(",");
  const quotes = useJson<QuotesResponse>(symbols.length ? `/api/quote?symbols=${q}` : null, { refreshMs: 60000 });
  const profiles = useJson<ProfilesResponse>(symbols.length ? `/api/profile?symbols=${q}` : null);
  const historySymbols = useMemo(
    () => (symbols.includes(BENCHMARK) ? symbols : [...symbols, BENCHMARK]),
    [symbols],
  );
  // A year of history saved in this browser is used right away; fresh data replaces it.
  const candles = useCandles(historySymbols, "1Y", { enabled: historyEnabled && symbols.length > 0 && quotes.data != null });

  const quoteMap = useMemo(() => quotes.data?.quotes ?? {}, [quotes.data]);
  const priced = useMemo(
    () => symbols.filter((s) => Number.isFinite(quoteMap[s]?.price)),
    [symbols, quoteMap],
  );

  const pendingHistory = useMemo(() => {
    if (!candles.data || candles.data.range !== "1Y") return [];
    const c = candles.data.candles ?? {};
    return [...priced, BENCHMARK].filter((s, i, a) => a.indexOf(s) === i && (c[s]?.length ?? 0) < 30);
  }, [candles.data, priced]);

  const reload = candles.reload;
  const stalled =
    pendingHistory.length > 0 || candles.cachedAt !== null || (!candles.loading && candles.error !== null);
  useEffect(() => {
    if (!stalled) return;
    const id = setTimeout(reload, 15_000);
    return () => clearTimeout(id);
  }, [stalled, reload, candles.data, candles.loading]);

  const analytics = useMemo(() => {
    if (!quotes.data || priced.length === 0) return null;
    const positions = aggregatePositions(
      holdings.filter((h) => priced.includes(h.symbol.toUpperCase())),
      quoteMap,
      {},
    );
    const total = positions.reduce((s, p) => s + p.marketValue, 0);
    if (!(total > 0)) return null;
    const prof = profiles.data?.profiles ?? {};
    return analyzePortfolio({
      holdings: positions.map((p) => ({
        symbol: p.symbol,
        weight: p.marketValue / total,
        sector: prof[p.symbol]?.sector,
      })),
      shares: sharesBySymbol(holdings),
      candles: candles.data?.range === "1Y" ? (candles.data.candles ?? {}) : {},
    });
  }, [quotes.data, priced, holdings, quoteMap, profiles.data, candles.data]);

  return {
    analytics,
    pendingHistory,
    covered: priced.length,
    loading: quotes.loading && !quotes.data,
  };
}
