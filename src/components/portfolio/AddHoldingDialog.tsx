"use client";

import { useEffect, useRef, useState } from "react";
import type { QuotesResponse, SearchResponse } from "@/lib/api-types";
import type { Holding } from "@/lib/portfolio/types";

const today = () => new Date().toISOString().slice(0, 10);

export function AddHoldingDialog({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (h: Omit<Holding, "id">) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResponse["results"]>([]);
  const [symbol, setSymbol] = useState("");
  const [shares, setShares] = useState("");
  const [entryPrice, setEntryPrice] = useState("");
  const [entryDate, setEntryDate] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset when opened.
  useEffect(() => {
    if (open) {
      setQuery("");
      setResults([]);
      setSymbol("");
      setShares("");
      setEntryPrice("");
      setEntryDate(today());
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  // Debounced symbol search.
  useEffect(() => {
    if (!open || symbol || query.trim().length === 0) {
      setResults([]);
      return;
    }
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        const json = (await res.json()) as SearchResponse;
        setResults(json.results ?? []);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => clearTimeout(id);
  }, [query, open, symbol]);

  // Esc to close.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const chooseSymbol = async (sym: string, nm: string) => {
    setSymbol(sym);
    setQuery(`${sym} — ${nm}`);
    setResults([]);
    // Prefill entry price with the current price as a convenience.
    try {
      const res = await fetch(`/api/quote?symbol=${encodeURIComponent(sym)}`);
      const json = (await res.json()) as QuotesResponse;
      const price = json.quotes?.[sym]?.price;
      if (price && !entryPrice) setEntryPrice(String(price));
    } catch {
      /* ignore */
    }
  };

  const submit = () => {
    const sym = (symbol || query).trim().toUpperCase().split(" ")[0];
    const sharesNum = Number(shares);
    const priceNum = Number(entryPrice);
    if (!sym) return setError("Enter a ticker symbol.");
    if (!Number.isFinite(sharesNum) || sharesNum <= 0) return setError("Shares must be greater than 0.");
    if (!Number.isFinite(priceNum) || priceNum < 0) return setError("Enter a valid entry price.");
    onAdd({ symbol: sym, shares: sharesNum, entryPrice: priceNum, entryDate });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add holding"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5 shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[color:var(--color-text)]">Add a holding</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]"
          >
            ✕
          </button>
        </div>

        <div className="grid gap-3">
          <div className="relative">
            <label className="mb-1 block text-xs font-medium text-[color:var(--color-muted)]">
              Ticker
            </label>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSymbol("");
              }}
              placeholder="Search AAPL, NVDA, SPY…"
              className="w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
            />
            {results.length > 0 && (
              <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-elevated)] shadow-xl">
                {results.map((r) => (
                  <li key={r.symbol}>
                    <button
                      onClick={() => chooseSymbol(r.symbol, r.name)}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-[color:var(--color-surface-2)]"
                    >
                      <span className="tnum font-semibold text-[color:var(--color-text)]">{r.symbol}</span>
                      <span className="ml-3 truncate text-xs text-[color:var(--color-muted)]">{r.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[color:var(--color-muted)]">Shares</label>
              <input
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                inputMode="decimal"
                placeholder="10"
                className="tnum w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[color:var(--color-muted)]">
                Entry price
              </label>
              <input
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                inputMode="decimal"
                placeholder="0.00"
                className="tnum w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[color:var(--color-muted)]">
              Purchase date
            </label>
            <input
              type="date"
              value={entryDate}
              max={today()}
              onChange={(e) => setEntryDate(e.target.value)}
              className="tnum w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
            />
          </div>

          {error && <p className="text-xs text-[color:var(--color-down)]">{error}</p>}

          <button
            onClick={submit}
            className="mt-1 w-full rounded-lg bg-[color:var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-[color:var(--color-brand-ink)] transition-opacity hover:opacity-90"
          >
            Add holding
          </button>
          <p className="text-center text-[11px] text-[color:var(--color-faint)]">
            Saved only in this browser. Nothing is sent to a server.
          </p>
        </div>
      </div>
    </div>
  );
}
