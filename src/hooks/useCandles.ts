"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useJson } from "@/hooks/useJson";
import { useDebounce } from "@/hooks/useDebounce";
import type { CandlesResponse } from "@/lib/api-types";
import type { RangeKey } from "@/lib/market/types";
import { pickCandles, saveCandles } from "@/lib/chart-cache";
import { loadChartCache, saveChartCache } from "@/lib/portfolio/storage";

export interface CandlesState {
  /** candles for `range` (never a previous range's), fresh or saved; null = nothing to draw yet */
  data: CandlesResponse | null;
  /** set when `data` is a saved chart from this browser (when it was saved) */
  cachedAt: number | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

const noop = () => () => {};

/**
 * Chart candles for `symbols` on `range`, through `/api/candles`, backed by
 * this browser's chart cache: a complete saved chart is shown instantly (with
 * `cachedAt` so the UI can say how old it is) while fresh data loads, and
 * every complete fresh load is saved for next time. Range changes are
 * debounced so clicking through timeframes doesn't fire a fetch per click.
 * `enabled: false` stops fetching but still serves a saved chart.
 */
export function useCandles(
  symbols: string[],
  range: RangeKey,
  { enabled = true, refreshMs }: { enabled?: boolean; refreshMs?: number } = {},
): CandlesState {
  const syms = useMemo(() => [...new Set(symbols.map((s) => s.toUpperCase()))].sort(), [symbols]);
  const q = syms.join(",");
  const fetchRange = useDebounce(range, 350);
  const state = useJson<CandlesResponse>(
    enabled && q ? `/api/candles?symbols=${q}&range=${fetchRange}` : null,
    { refreshMs },
  );
  // localStorage only exists after hydration; server render and hydration use fresh data only.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const [mountedAt] = useState(() => Date.now());

  // Save every complete fresh load for next time.
  useEffect(() => {
    const d = state.data;
    if (!d?.candles) return;
    const cache = loadChartCache();
    const next = saveCandles(cache, Object.keys(d.candles), d.range, d.candles, Date.now());
    if (next !== cache) saveChartCache(next);
  }, [state.data]);

  const fresh = state.data?.range === range ? (state.data.candles ?? null) : null;
  const picked = useMemo(
    () =>
      hydrated
        ? pickCandles(syms, range, fresh, loadChartCache(), mountedAt)
        : { candles: fresh ?? {}, cachedAt: null },
    [hydrated, syms, range, fresh, mountedAt],
  );

  const data = useMemo<CandlesResponse | null>(
    () =>
      picked.cachedAt !== null
        ? { range, candles: picked.candles, live: state.data?.live ?? true }
        : state.data?.range === range
          ? state.data
          : null,
    [picked, range, state.data],
  );

  return { data, cachedAt: picked.cachedAt, loading: state.loading, error: state.error, reload: state.reload };
}
