"use client";

import { useCallback, useEffect, useState } from "react";
import { hasStoredHoldings, loadHoldings, newId, saveHoldings } from "@/lib/portfolio/storage";
import { sampleHoldings } from "@/lib/portfolio/sample";
import type { Holding } from "@/lib/portfolio/types";

export interface PortfolioApi {
  holdings: Holding[];
  /** true once localStorage has been read (avoids SSR/hydration flashes) */
  ready: boolean;
  /** whether the user has ever saved holdings (distinguishes new vs. empty) */
  seeded: boolean;
  addHolding: (h: Omit<Holding, "id">) => void;
  updateHolding: (id: string, patch: Partial<Omit<Holding, "id">>) => void;
  removeHolding: (id: string) => void;
  /** Bulk add (or replace everything with) imported holdings. */
  importHoldings: (rows: Omit<Holding, "id">[], mode: "add" | "replace") => void;
  /** Replace every holding exactly (restore from backup — ids preserved). */
  replaceAll: (holdings: Holding[]) => void;
  loadSample: () => void;
  clearAll: () => void;
}

export function usePortfolio(): PortfolioApi {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [ready, setReady] = useState(false);
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    setHoldings(loadHoldings());
    setSeeded(hasStoredHoldings());
    setReady(true);
  }, []);

  const commit = useCallback((next: Holding[]) => {
    saveHoldings(next);
    setSeeded(true);
    return next;
  }, []);

  const addHolding = useCallback(
    (h: Omit<Holding, "id">) => {
      setHoldings((prev) => commit([...prev, { ...h, id: newId() }]));
    },
    [commit],
  );

  const updateHolding = useCallback(
    (id: string, patch: Partial<Omit<Holding, "id">>) => {
      setHoldings((prev) => commit(prev.map((h) => (h.id === id ? { ...h, ...patch } : h))));
    },
    [commit],
  );

  const removeHolding = useCallback(
    (id: string) => {
      setHoldings((prev) => commit(prev.filter((x) => x.id !== id)));
    },
    [commit],
  );

  const importHoldings = useCallback(
    (rows: Omit<Holding, "id">[], mode: "add" | "replace") => {
      const added = rows.map((h) => ({ ...h, id: newId() }));
      setHoldings((prev) => commit(mode === "replace" ? added : [...prev, ...added]));
    },
    [commit],
  );

  const replaceAll = useCallback(
    (next: Holding[]) => {
      setHoldings(commit(next.map((h) => ({ ...h }))));
    },
    [commit],
  );

  const loadSample = useCallback(() => {
    setHoldings(commit(sampleHoldings()));
  }, [commit]);

  const clearAll = useCallback(() => {
    setHoldings(commit([]));
  }, [commit]);

  return { holdings, ready, seeded, addHolding, updateHolding, removeHolding, importHoldings, replaceAll, loadSample, clearAll };
}
