"use client";

import { useEffect, useMemo, useState } from "react";
import type { OptionTrade, RealizedLot, StockTrade, Trade } from "@/lib/portfolio/types";
import { summarizeRealized, tradeSymbol, type LedgerIssue } from "@/lib/portfolio/ledger";
import type { OptionRealized } from "@/lib/portfolio/options";
import { formatCurrency } from "@/lib/format";
import { Delta } from "@/components/ui/Delta";
import { describeTrade } from "./tradeText";

/** qty = shares (stock) or contracts (option); price = price/share or premium/share */
type Draft = { side: "buy" | "sell"; qty: string; price: string; fees: string; date: string };

const input =
  "tnum w-full rounded-md border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-2 py-1 text-xs text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]";

const TONE_CLASS = {
  up: "bg-[color:var(--color-up-soft)] text-[color:var(--color-up)]",
  down: "bg-[color:var(--color-down-soft)] text-[color:var(--color-down)]",
  neutral: "bg-[color:var(--color-surface-2)] text-[color:var(--color-muted)]",
};

/**
 * The ledger: every stock and option trade, newest first. Edit or delete any
 * trade; open positions and realized gains recompute from the whole history.
 */
export function TradesDialog({
  trades,
  realized,
  optionRealized,
  issues,
  onAdd,
  onUpdate,
  onRemove,
  onClearAll,
  onClose,
}: {
  trades: Trade[];
  realized: RealizedLot[];
  optionRealized: OptionRealized[];
  issues: LedgerIssue[];
  onAdd: () => void;
  onUpdate: (id: string, patch: Partial<Omit<StockTrade, "id" | "kind">> | Partial<Omit<OptionTrade, "id" | "kind">>) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("ALL");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [year] = useState(() => new Date().getFullYear());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const symbols = useMemo(() => [...new Set(trades.map(tradeSymbol))].sort(), [trades]);
  const shown = useMemo(
    () =>
      trades
        .map((t, i) => ({ t, i }))
        .filter(({ t }) => filter === "ALL" || tradeSymbol(t) === filter)
        .sort((a, b) => b.t.date.localeCompare(a.t.date) || b.i - a.i)
        .map(({ t }) => t),
    [trades, filter],
  );
  const issueById = useMemo(() => new Map(issues.map((i) => [i.tradeId, i.message])), [issues]);
  const sym = filter === "ALL" ? undefined : filter;

  // Realized = stock sales + option closes/expiries (assign/exercise fold into stock).
  const stockYtd = summarizeRealized(realized, { year, symbol: sym });
  const stockAll = summarizeRealized(realized, { symbol: sym });
  const optRows = optionRealized.filter((r) => !sym || r.underlying === sym);
  const optYtd = optRows.filter((r) => r.closeDate.startsWith(`${year}-`)).reduce((s, r) => s + r.gain, 0);
  const optAll = optRows.reduce((s, r) => s + r.gain, 0);
  const anyRealized = stockAll.count > 0 || optRows.length > 0;

  const startEdit = (t: Trade) => {
    setEditing(t.id);
    setError(null);
    setDraft(
      t.kind === "stock"
        ? { side: t.side, qty: String(t.shares), price: String(t.price), fees: t.fees ? String(t.fees) : "", date: t.date }
        : { side: "buy", qty: String(t.contracts), price: String(t.premium), fees: t.fees ? String(t.fees) : "", date: t.date },
    );
  };

  const save = (t: Trade) => {
    if (!draft) return;
    const qty = Number(draft.qty);
    const price = Number(draft.price);
    const fees = draft.fees.trim() === "" ? 0 : Number(draft.fees);
    if (!(qty > 0)) return setError(t.kind === "stock" ? "Shares must be greater than 0." : "Contracts must be greater than 0.");
    if (!(price >= 0) || !Number.isFinite(price)) return setError("Enter a valid price.");
    if (!(fees >= 0) || !Number.isFinite(fees)) return setError("Fees can't be negative.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return setError("Enter a valid date.");
    if (t.kind === "stock") onUpdate(t.id, { side: draft.side, shares: qty, price, fees: fees || undefined, date: draft.date });
    else onUpdate(t.id, { contracts: qty, premium: price, fees: fees || undefined, date: draft.date });
    setEditing(null);
    setDraft(null);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Trades">
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[color:var(--color-border)] px-5 py-4">
          <h2 className="text-base font-semibold text-[color:var(--color-text)]">Trades</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={onAdd}
              className="rounded-lg bg-[color:var(--color-brand)] px-3 py-1.5 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
            >
              + Add trade
            </button>
            <button onClick={onClose} aria-label="Close" className="px-1 text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
              ✕
            </button>
          </div>
        </div>

        <div className="border-b border-[color:var(--color-border)] px-5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[color:var(--color-muted)]">
              <p>
                Realized {sym ? `in ${sym} ` : ""}this year: <Delta value={stockYtd.total + optYtd} className="text-sm font-semibold" />
                <span className="ml-3">All time:</span> <Delta value={stockAll.total + optAll} className="text-sm font-semibold" />
              </p>
              {anyRealized && (
                <p className="mt-0.5 text-[11px] text-[color:var(--color-faint)]">
                  This year — stocks: short-term {formatCurrency(stockYtd.shortTerm)} · long-term {formatCurrency(stockYtd.longTerm)} ·
                  options {formatCurrency(optYtd)} · FIFO
                </p>
              )}
            </div>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter by symbol"
              className="rounded-md border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-2 py-1 text-xs text-[color:var(--color-text)]"
            >
              <option value="ALL">All symbols</option>
              {symbols.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          {issues.length > 0 && (
            <p className="mt-2 rounded-md bg-[color:var(--color-warn-soft)] px-2 py-1 text-[11px] text-[color:var(--color-text)]">
              {issues.length} trade{issues.length === 1 ? " needs" : "s need"} attention — highlighted below.
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-[color:var(--color-muted)]">No trades yet.</p>
          ) : (
            <ul className="divide-y divide-[color:var(--color-border-soft)]">
              {shown.map((t) => {
                // Generated stock trades (from assignment) carry the option trade's id + ":stock".
                const issue = issueById.get(t.id) ?? issueById.get(`${t.id}:stock`);
                const isEditing = editing === t.id && draft;
                const d = describeTrade(t);
                return (
                  <li key={t.id} className={`py-2.5 ${issue ? "-mx-2 rounded-md bg-[color:var(--color-warn-soft)] px-2" : ""}`}>
                    {isEditing ? (
                      <div className="grid gap-2">
                        {t.kind === "option" && (
                          <p className="text-xs text-[color:var(--color-muted)]">{d.title} — edit contracts, premium/share, fees, date</p>
                        )}
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                          {t.kind === "stock" && (
                            <select
                              value={draft.side}
                              onChange={(e) => setDraft({ ...draft, side: e.target.value as "buy" | "sell" })}
                              aria-label="Side"
                              className={input}
                            >
                              <option value="buy">Buy</option>
                              <option value="sell">Sell</option>
                            </select>
                          )}
                          <input
                            aria-label={t.kind === "stock" ? "Shares" : "Contracts"}
                            value={draft.qty}
                            onChange={(e) => setDraft({ ...draft, qty: e.target.value })}
                            inputMode="decimal"
                            className={input}
                          />
                          <input
                            aria-label={t.kind === "stock" ? "Price" : "Premium"}
                            value={draft.price}
                            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                            inputMode="decimal"
                            className={input}
                          />
                          <input aria-label="Fees" placeholder="Fees" value={draft.fees} onChange={(e) => setDraft({ ...draft, fees: e.target.value })} inputMode="decimal" className={input} />
                          <input aria-label="Date" type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className={input} />
                        </div>
                        {error && <p className="text-[11px] text-[color:var(--color-down)]">{error}</p>}
                        <div className="flex gap-3 text-xs">
                          <button onClick={() => save(t)} className="font-semibold text-[color:var(--color-brand-text)]">
                            Save
                          </button>
                          <button onClick={() => (setEditing(null), setDraft(null))} className="text-[color:var(--color-muted)]">
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className={`w-12 shrink-0 rounded px-1 py-0.5 text-center text-[10px] font-semibold uppercase ${TONE_CLASS[d.tone]}`}>
                          {d.tag}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="tnum truncate text-sm font-medium text-[color:var(--color-text)]">{d.title}</p>
                          <p className="tnum text-[11px] text-[color:var(--color-faint)]">
                            {t.date} · {d.detail}
                          </p>
                          {issue && <p className="mt-0.5 text-[11px] font-medium text-[color:var(--color-warn)]">{issue}</p>}
                        </div>
                        {confirmDelete === t.id ? (
                          <span className="flex shrink-0 gap-2 text-xs">
                            <button onClick={() => (onRemove(t.id), setConfirmDelete(null))} className="font-semibold text-[color:var(--color-down)]">
                              Delete
                            </button>
                            <button onClick={() => setConfirmDelete(null)} className="text-[color:var(--color-muted)]">
                              Keep
                            </button>
                          </span>
                        ) : (
                          <span className="flex shrink-0 gap-3 text-xs">
                            {(t.kind === "stock" || t.action !== "expire") && (
                              <button onClick={() => startEdit(t)} className="text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]">
                                Edit
                              </button>
                            )}
                            <button onClick={() => setConfirmDelete(t.id)} className="text-[color:var(--color-muted)] hover:text-[color:var(--color-down)]">
                              Delete
                            </button>
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[color:var(--color-border)] px-5 py-3 text-xs">
          <span className="text-[color:var(--color-faint)]">
            {trades.length} trade{trades.length === 1 ? "" : "s"} · positions & gains recompute from this list
          </span>
          {trades.length > 0 &&
            (confirmClear ? (
              <span className="flex gap-3">
                <button onClick={() => (onClearAll(), setConfirmClear(false))} className="font-semibold text-[color:var(--color-down)]">
                  Delete all trades
                </button>
                <button onClick={() => setConfirmClear(false)} className="text-[color:var(--color-muted)]">
                  Cancel
                </button>
              </span>
            ) : (
              <button onClick={() => setConfirmClear(true)} className="text-[color:var(--color-muted)] hover:text-[color:var(--color-down)]">
                Clear all
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
