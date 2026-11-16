"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { QuotesResponse, SearchResponse } from "@/lib/api-types";
import type { StockTrade, Trade } from "@/lib/portfolio/types";
import { sharesHeldOn } from "@/lib/portfolio/ledger";
import { normalizeSymbol } from "@/lib/market/instruments";

/** Today's date in the user's local time zone ("YYYY-MM-DD"). */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const field =
  "tnum w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]";
const label = "mb-1 block text-xs font-medium text-[color:var(--color-muted)]";

/**
 * Record a buy or sell. Sells are checked against the shares the ledger says
 * you held on that date, so the books can't go negative. Mount with a fresh
 * `key` per open so every trade starts blank.
 */
export function AddTradeDialog({
  open,
  onClose,
  onAdd,
  trades,
  defaultSymbol,
  defaultSide = "buy",
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (t: Omit<StockTrade, "id">) => void;
  trades: Trade[];
  defaultSymbol?: string;
  defaultSide?: "buy" | "sell";
}) {
  const [side, setSide] = useState<"buy" | "sell">(defaultSide);
  const [query, setQuery] = useState(defaultSymbol ?? "");
  const [results, setResults] = useState<SearchResponse["results"]>([]);
  const [symbol, setSymbol] = useState(defaultSymbol ?? "");
  const [shares, setShares] = useState("");
  const [price, setPrice] = useState("");
  const [fees, setFees] = useState("");
  const [date, setDate] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && !defaultSymbol) setTimeout(() => inputRef.current?.focus(), 40);
  }, [open, defaultSymbol]);

  // Debounced symbol search.
  useEffect(() => {
    if (!open || symbol || query.trim().length === 0) return;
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sym = normalizeSymbol((symbol || query).trim().split(" ")[0]);
  const held = useMemo(() => (sym ? sharesHeldOn(trades, sym, date) : 0), [trades, sym, date]);

  if (!open) return null;

  const chooseSymbol = async (s: string, nm: string) => {
    setSymbol(s);
    setQuery(`${s} — ${nm}`);
    setResults([]);
    // Prefill the price with the current quote as a convenience.
    try {
      const res = await fetch(`/api/quote?symbol=${encodeURIComponent(s)}`);
      const json = (await res.json()) as QuotesResponse;
      const p = json.quotes?.[s]?.price;
      if (p && !price) setPrice(String(p));
    } catch {
      /* ignore */
    }
  };

  const submit = () => {
    const sharesNum = Number(shares);
    const priceNum = Number(price);
    const feesNum = fees.trim() === "" ? 0 : Number(fees);
    if (!sym) return setError("Enter a ticker symbol.");
    if (!Number.isFinite(sharesNum) || sharesNum <= 0) return setError("Shares must be greater than 0.");
    if (!Number.isFinite(priceNum) || priceNum < 0) return setError("Enter a valid price per share.");
    if (!Number.isFinite(feesNum) || feesNum < 0) return setError("Fees can't be negative.");
    if (date > today()) return setError("Trade date can't be in the future.");
    if (side === "sell" && sharesNum > held + 1e-9) {
      return setError(
        held > 0
          ? `You held ${held} ${sym} on ${date}, so you can sell at most ${held}.`
          : `There's no ${sym} position on ${date} to sell. Add the buy first (or check the date).`,
      );
    }
    onAdd({ kind: "stock", symbol: sym, side, shares: sharesNum, price: priceNum, ...(feesNum ? { fees: feesNum } : {}), date });
    onClose();
  };

  const tab = (s: "buy" | "sell", text: string) => (
    <button
      onClick={() => {
        setSide(s);
        setError(null);
      }}
      aria-pressed={side === s}
      className={`flex-1 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
        side === s
          ? s === "buy"
            ? "bg-[color:var(--color-up-soft)] text-[color:var(--color-up)]"
            : "bg-[color:var(--color-down-soft)] text-[color:var(--color-down)]"
          : "text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
      }`}
    >
      {text}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Add a trade">
      <div
        className="w-full max-w-md rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5 shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[color:var(--color-text)]">Add a trade</h2>
          <button onClick={onClose} aria-label="Close" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
            ✕
          </button>
        </div>

        <div className="grid gap-3">
          <div className="flex gap-1 rounded-lg bg-[color:var(--color-bg)] p-1">
            {tab("buy", "Buy")}
            {tab("sell", "Sell")}
          </div>

          <div className="relative">
            <label className={label}>Ticker</label>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSymbol("");
                if (!e.target.value.trim()) setResults([]);
              }}
              placeholder="Search AAPL, NVDA, SPY…"
              className={field}
            />
            {results.length > 0 && !symbol && (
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
            {side === "sell" && sym && (
              <p className="mt-1 text-[11px] text-[color:var(--color-faint)]">
                You held <span className="tnum font-medium text-[color:var(--color-muted)]">{held}</span> {sym} on {date}.
                {held > 0 && (
                  <button onClick={() => setShares(String(held))} className="ml-1 text-[color:var(--color-brand-text)] hover:underline">
                    Sell all
                  </button>
                )}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Shares</label>
              <input value={shares} onChange={(e) => setShares(e.target.value)} inputMode="decimal" placeholder="10" className={field} />
            </div>
            <div>
              <label className={label}>{side === "buy" ? "Price paid / share" : "Sale price / share"}</label>
              <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="0.00" className={field} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>{side === "buy" ? "Purchase date" : "Sale date"}</label>
              <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} className={field} />
            </div>
            <div>
              <label className={label}>
                Fees <span className="font-normal text-[color:var(--color-faint)]">(optional)</span>
              </label>
              <input value={fees} onChange={(e) => setFees(e.target.value)} inputMode="decimal" placeholder="0.00" className={field} />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[color:var(--color-down)]">
              {error}
            </p>
          )}

          <button
            onClick={submit}
            className="mt-1 w-full rounded-lg bg-[color:var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-[color:var(--color-brand-ink)] transition-opacity hover:opacity-90"
          >
            {side === "buy" ? "Add buy" : "Record sale"}
          </button>
          <p className="text-center text-[11px] text-[color:var(--color-faint)]">Saved in this browser — and to your Perch account if you&apos;re signed in.</p>
        </div>
      </div>
    </div>
  );
}
