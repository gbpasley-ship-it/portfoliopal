"use client";

import { useMemo } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useJson } from "@/hooks/useJson";
import type { ProfilesResponse } from "@/lib/api-types";
import type { CompanyRef } from "@/lib/news/match";
import { uniqueSymbols } from "@/lib/portfolio/math";

/**
 * The user's holdings as {symbol, name} — what news cards match stories
 * against to show "which of your holdings this is about". Names come from the
 * profile endpoint (server-cached); until they arrive, matching falls back to
 * tickers alone.
 */
export function useHoldingRefs(): CompanyRef[] {
  const { holdings } = usePortfolio();
  const symbols = useMemo(() => uniqueSymbols(holdings).sort(), [holdings]);
  const { data } = useJson<ProfilesResponse>(symbols.length ? `/api/profile?symbols=${symbols.join(",")}` : null);
  return useMemo(
    () => symbols.map((symbol) => ({ symbol, name: data?.profiles?.[symbol]?.name })),
    [symbols, data],
  );
}
