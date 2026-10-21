"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { hasStoredPortfolio, loadTrades, newId, saveTrades } from "@/lib/portfolio/storage";
import { sampleTrades } from "@/lib/portfolio/sample";
import { computeLedger, holdingsToTrades, type LedgerIssue } from "@/lib/portfolio/ledger";
import type { Holding, RealizedLot, StockTrade, Trade } from "@/lib/portfolio/types";

export interface PortfolioApi {
  /** the ledger — source of truth */
  trades: Trade[];
  /** open lots DERIVED from trades (FIFO) — what charts, analytics, news… read */
  holdings: Holding[];
  /** closed lot slices with realized gains */
  realized: RealizedLot[];
  /** problems found in the ledger (e.g. selling more than held) */
  issues: LedgerIssue[];
  /** true once localStorage has been read (avoids SSR/hydration flashes) */
  ready: boolean;
  /** whether the user has ever saved a portfolio (distinguishes new vs. empty) */
  seeded: boolean;
  /** this load converted pre-ledger holdings into opening buy trades */
  migrated: boolean;
  addTrade: (t: Omit<StockTrade, "id">) => void;
  updateTrade: (id: string, patch: Partial<Omit<StockTrade, "id" | "kind">>) => void;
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
    const loaded = loadTrades();
    setTrades(loaded.trades);
    setMigrated(loaded.migrated);
    setSeeded(hasStoredPortfolio());
    setReady(true);
  }, []);

  const ledger = useMemo(() => computeLedger(trades), [trades]);

  const commit = useCallback((next: Trade[]) => {
    saveTrades(next);
    setSeeded(true);
    return next;
  }, []);

  const addTrade = useCallback(
    (t: Omit<StockTrade, "id">) => {
      setTrades((prev) => commit([...prev, { ...t, symbol: t.symbol.trim().toUpperCase(), id: newId() }]));
    },
    [commit],
  );

  const updateTrade = useCallback(
    (id: string, patch: Partial<Omit<StockTrade, "id" | "kind">>) => {
      setTrades((prev) =>
        commit(
          prev.map((t) =>
            t.id === id ? { ...t, ...patch, ...(patch.symbol ? { symbol: patch.symbol.trim().toUpperCase() } : {}) } : t,
          ),
        ),
      );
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
      setTrades((prev) => commit(prev.filter((t) => t.symbol.toUpperCase() !== sym)));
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
    setTrades(commit([]));
  }, [commit]);

  return {
    trades,
    holdings: ledger.lots,
    realized: ledger.realized,
    issues: ledger.issues,
    ready,
    seeded,
    migrated,
    addTrade,
    updateTrade,
    removeTrade,
    removeSymbol,
    importHoldings,
    replaceTrades,
    loadSample,
    clearAll,
  };
}
