"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DATA_CHANGED_EVENT, clearChartCache, hasStoredPortfolio, loadTrades, newId, saveTrades } from "@/lib/portfolio/storage";
import { sampleTrades } from "@/lib/portfolio/sample";
import { computeBook, holdingsToTrades, type LedgerIssue } from "@/lib/portfolio/ledger";
import type { OptionsResult } from "@/lib/portfolio/options";
import type { Holding, OptionTrade, RealizedLot, StockTrade, Trade } from "@/lib/portfolio/types";

/** A trade before it has an id. */
export type NewTrade = Omit<StockTrade, "id"> | Omit<OptionTrade, "id">;

export interface PortfolioApi {
  /** the ledger — source of truth */
  trades: Trade[];
  /** open lots DERIVED from trades (FIFO) — what charts, analytics, news… read */
  holdings: Holding[];
  /** closed lot slices with realized gains */
  realized: RealizedLot[];
  /** problems found in the ledger (e.g. selling more than held) */
  issues: LedgerIssue[];
  /** open option positions, closed option results, generated stock trades */
  options: OptionsResult;
  /** true once localStorage has been read (avoids SSR/hydration flashes) */
  ready: boolean;
  /** whether the user has ever saved a portfolio (distinguishes new vs. empty) */
  seeded: boolean;
  /** this load converted pre-ledger holdings into opening buy trades */
  migrated: boolean;
  addTrade: (t: NewTrade) => void;
  /** add several trades at once (e.g. both legs of a roll) */
  addTrades: (ts: NewTrade[]) => void;
  updateTrade: (id: string, patch: Partial<Omit<StockTrade, "id" | "kind">> | Partial<Omit<OptionTrade, "id" | "kind">>) => void;
  removeTrade: (id: string) => void;
  /** delete every trade in a symbol (removes it from Perch entirely) */
  removeSymbol: (symbol: string) => void;
  /** Bulk add (or replace everything with) imported positions, as opening buys. */
  importHoldings: (rows: Omit<Holding, "id">[], mode: "add" | "replace") => void;
  /** Replace the whole ledger exactly (restore from backup — ids preserved). */
  replaceTrades: (trades: Trade[]) => void;
  loadSample: () => void;
  clearAll: () => void;
}

export function usePortfolio(): PortfolioApi {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [ready, setReady] = useState(false);
  const [seeded, setSeeded] = useState(false);
  const [migrated, setMigrated] = useState(false);

  useEffect(() => {
    const load = () => {
      const loaded = loadTrades();
      setTrades(loaded.trades);
      setMigrated(loaded.migrated);
      setSeeded(hasStoredPortfolio());
    };
    load();
    setReady(true);
    // Other views, other tabs, and cloud sync can change the stored portfolio.
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key.startsWith("perch.trades") || e.key.startsWith("perch.holdings")) load();
    };
    window.addEventListener(DATA_CHANGED_EVENT, load);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(DATA_CHANGED_EVENT, load);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const ledger = useMemo(() => computeBook(trades), [trades]);

  const commit = useCallback((next: Trade[]) => {
    saveTrades(next);
    setSeeded(true);
    return next;
  }, []);

  const addTrades = useCallback(
    (ts: NewTrade[]) => {
      const added = ts.map((t): Trade =>
        t.kind === "stock"
          ? { ...t, symbol: t.symbol.trim().toUpperCase(), id: newId() }
          : { ...t, underlying: t.underlying.trim().toUpperCase(), id: newId() },
      );
      setTrades((prev) => commit([...prev, ...added]));
    },
    [commit],
  );
  const addTrade = useCallback((t: NewTrade) => addTrades([t]), [addTrades]);

  const updateTrade = useCallback(
    (id: string, patch: Partial<Omit<StockTrade, "id" | "kind">> | Partial<Omit<OptionTrade, "id" | "kind">>) => {
      setTrades((prev) => commit(prev.map((t) => (t.id === id ? ({ ...t, ...patch } as Trade) : t))));
    },
    [commit],
  );

  const removeTrade = useCallback(
    (id: string) => {
      setTrades((prev) => commit(prev.filter((t) => t.id !== id)));
    },
    [commit],
  );

  const removeSymbol = useCallback(
    (symbol: string) => {
      const sym = symbol.trim().toUpperCase();
      setTrades((prev) => commit(prev.filter((t) => (t.kind === "stock" ? t.symbol : t.underlying).toUpperCase() !== sym)));
    },
    [commit],
  );

  const importHoldings = useCallback(
    (rows: Omit<Holding, "id">[], mode: "add" | "replace") => {
      const added = holdingsToTrades(rows.map((h) => ({ ...h, id: newId() })));
      setTrades((prev) => commit(mode === "replace" ? added : [...prev, ...added]));
    },
    [commit],
  );

  const replaceTrades = useCallback(
    (next: Trade[]) => {
      setTrades(commit(next.map((t) => ({ ...t }))));
    },
    [commit],
  );

  const loadSample = useCallback(() => {
    setTrades(commit(sampleTrades()));
  }, [commit]);

  const clearAll = useCallback(() => {
    clearChartCache(); // saved charts would still hint at what you held
    setTrades(commit([]));
  }, [commit]);

  return {
    trades,
    holdings: ledger.lots,
    realized: ledger.realized,
    issues: ledger.issues,
    options: ledger.options,
    ready,
    seeded,
    migrated,
    addTrade,
    addTrades,
    updateTrade,
    removeTrade,
    removeSymbol,
    importHoldings,
    replaceTrades,
    loadSample,
    clearAll,
  };
}
