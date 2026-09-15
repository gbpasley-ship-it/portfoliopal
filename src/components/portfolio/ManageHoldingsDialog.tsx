"use client";

import { useEffect, useState } from "react";
import type { Holding } from "@/lib/portfolio/types";
import { formatCurrency, formatDate, formatShares } from "@/lib/format";

interface Draft {
  shares: string;
  entryPrice: string;
  entryDate: string;
}

export function ManageHoldingsDialog({
  open,
  onClose,
  holdings,
  onAdd,
  onUpdate,
  onRemove,
  onClearAll,
}: {
  open: boolean;
  onClose: () => void;
  holdings: Holding[];
  onAdd: () => void;
  onUpdate: (id: string, patch: Partial<Omit<Holding, "id">>) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({ shares: "", entryPrice: "", entryDate: "" });
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setError(null);
      setConfirmClear(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sorted = [...holdings].sort(
    (a, b) => a.symbol.localeCompare(b.symbol) || a.entryDate.localeCompare(b.entryDate),
  );

  const startEdit = (h: Holding) => {
    setEditingId(h.id);
    setError(null);
    setDraft({
      shares: String(h.shares),
      entryPrice: String(h.entryPrice),
      entryDate: h.entryDate,
    });
  };

  const saveEdit = (id: string) => {
    const shares = Number(draft.shares);
    const entryPrice = Number(draft.entryPrice);
    if (!Number.isFinite(shares) || shares <= 0) return setError("Shares must be greater than 0.");
    if (!Number.isFinite(entryPrice) || entryPrice < 0) return setError("Enter a valid entry price.");
    onUpdate(id, { shares, entryPrice, entryDate: draft.entryDate });
    setEditingId(null);
    setError(null);
  };

  const inputClass =
    "tnum w-full rounded-md border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-2 py-1.5 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]";

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manage holdings"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[color:var(--color-border)] p-5">
          <div>
            <h2 className="text-base font-semibold text-[color:var(--color-text)]">Manage holdings</h2>
            <p className="text-xs text-[color:var(--color-muted)]">
              {holdings.length} {holdings.length === 1 ? "lot" : "lots"} · stored only in this browser
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]"
          >
            ✕
          </button>
        </div>

        <div className="border-b border-[color:var(--color-border)] p-3">
          <button
            onClick={onAdd}
            className="w-full rounded-lg bg-[color:var(--color-brand)] px-4 py-2 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
          >
            + Add holding
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3">
          {sorted.length === 0 ? (
            <p className="p-4 text-center text-sm text-[color:var(--color-muted)]">
              No holdings yet. Add one above.
            </p>
          ) : (
            <ul className="grid gap-2">
              {sorted.map((h) =>
                editingId === h.id ? (
                  <li
                    key={h.id}
                    className="rounded-xl border border-[color:var(--color-brand)]/50 bg-[color:var(--color-surface-2)] p-3"
                  >
                    <div className="mb-2 tnum text-sm font-semibold text-[color:var(--color-text)]">
                      {h.symbol}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="text-[11px] text-[color:var(--color-muted)]">
                        Shares
                        <input
                          value={draft.shares}
                          inputMode="decimal"
                          onChange={(e) => setDraft((d) => ({ ...d, shares: e.target.value }))}
                          className={inputClass}
                        />
                      </label>
                      <label className="text-[11px] text-[color:var(--color-muted)]">
                        Entry price
                        <input
                          value={draft.entryPrice}
                          inputMode="decimal"
                          onChange={(e) => setDraft((d) => ({ ...d, entryPrice: e.target.value }))}
                          className={inputClass}
                        />
                      </label>
                      <label className="text-[11px] text-[color:var(--color-muted)]">
                        Date
                        <input
                          type="date"
                          value={draft.entryDate}
                          max={new Date().toISOString().slice(0, 10)}
                          onChange={(e) => setDraft((d) => ({ ...d, entryDate: e.target.value }))}
                          className={inputClass}
                        />
                      </label>
                    </div>
                    {error && <p className="mt-2 text-xs text-[color:var(--color-down)]">{error}</p>}
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        onClick={() => {
                          setEditingId(null);
                          setError(null);
                        }}
                        className="rounded-md px-3 py-1.5 text-sm text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => saveEdit(h.id)}
                        className="rounded-md bg-[color:var(--color-brand)] px-3 py-1.5 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
                      >
                        Save
                      </button>
                    </div>
                  </li>
                ) : (
                  <li
                    key={h.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-3"
                  >
                    <div className="min-w-0">
                      <div className="tnum text-sm font-semibold text-[color:var(--color-text)]">
                        {h.symbol}
                      </div>
                      <div className="tnum truncate text-xs text-[color:var(--color-muted)]">
                        {formatShares(h.shares)} sh @ {formatCurrency(h.entryPrice)} · {formatDate(Date.parse(h.entryDate))}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => startEdit(h)}
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[color:var(--color-muted)] hover:bg-[color:var(--color-surface-2)] hover:text-[color:var(--color-text)]"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => onRemove(h.id)}
                        aria-label={`Remove ${h.symbol} lot`}
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[color:var(--color-muted)] hover:bg-[color:var(--color-down-soft)] hover:text-[color:var(--color-down)]"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>

        {holdings.length > 0 && (
          <div className="flex items-center justify-between border-t border-[color:var(--color-border)] p-3">
            {confirmClear ? (
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs text-[color:var(--color-muted)]">Remove all holdings?</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmClear(false)}
                    className="rounded-md px-3 py-1.5 text-xs text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="rounded-md bg-[color:var(--color-down)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    Clear all
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setConfirmClear(true)}
                className="text-xs text-[color:var(--color-faint)] hover:text-[color:var(--color-down)]"
              >
                Clear all holdings
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
