"use client";

import { useEffect, useState } from "react";
import type { OptionTrade } from "@/lib/portfolio/types";
import { MULTIPLIER, contractLabel, type OptionPosition } from "@/lib/portfolio/options";
import { formatCurrency } from "@/lib/format";
import { newId } from "@/lib/portfolio/storage";
import { normalizeSymbol } from "@/lib/market/instruments";

type NewOptionTrade = Omit<OptionTrade, "id">;
export type OptionDialogMode =
  | { kind: "open"; underlying?: string }
  | { kind: "close" | "roll" | "expire" | "assign"; position: OptionPosition };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const field =
  "tnum w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]";
const label = "mb-1 block text-xs font-medium text-[color:var(--color-muted)]";
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

function Toggle<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-lg bg-[color:var(--color-bg)] p-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm font-semibold transition-colors ${
            value === v ? "bg-[color:var(--color-elevated)] text-[color:var(--color-text)]" : "text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * Record an option trade: open a position, or close / roll / mark expired /
 * assigned-or-exercised for an existing one. A roll is saved as two trades
 * (close + open) sharing a rollGroup. Mount with a fresh key per open.
 */
export function OptionTradeDialog({
  mode,
  onSave,
  onClose,
}: {
  mode: OptionDialogMode;
  onSave: (trades: NewOptionTrade[]) => void;
  onClose: () => void;
}) {
  const pos = mode.kind === "open" ? null : mode.position;
  const [underlying, setUnderlying] = useState(mode.kind === "open" ? (mode.underlying ?? "") : pos!.underlying);
  const [optionType, setOptionType] = useState<"call" | "put">(pos?.optionType ?? "put");
  const [direction, setDirection] = useState<"sto" | "bto">("sto");
  const [strike, setStrike] = useState(pos ? String(pos.strike) : "");
  const [expiry, setExpiry] = useState(pos?.expiry ?? "");
  const [contracts, setContracts] = useState(pos ? String(pos.contracts) : "1");
  const [premium, setPremium] = useState("");
  const [fees, setFees] = useState("");
  const [date, setDate] = useState(mode.kind === "expire" || mode.kind === "assign" ? (pos!.expiry < today() ? pos!.expiry : today()) : today());
  // roll: the new leg
  const [newStrike, setNewStrike] = useState(pos ? String(pos.strike) : "");
  const [newExpiry, setNewExpiry] = useState("");
  const [newPremium, setNewPremium] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isShort = pos?.side === "short";
  const closeAction: OptionTrade["action"] = isShort ? "btc" : "stc";
  const settleAction: OptionTrade["action"] = isShort ? "assign" : "exercise";
  const n = num(contracts);

  const title =
    mode.kind === "open"
      ? "Add an option trade"
      : mode.kind === "close"
        ? `Close ${contractLabel(pos!)}`
        : mode.kind === "roll"
          ? `Roll ${contractLabel(pos!)}`
          : mode.kind === "expire"
            ? `Expired: ${contractLabel(pos!)}`
            : `${isShort ? "Assigned" : "Exercised"}: ${contractLabel(pos!)}`;

  const save = () => {
    const f = fees.trim() === "" ? 0 : num(fees);
    if (!(n > 0)) return setError("Contracts must be greater than 0.");
    if (pos && n > pos.contracts + 1e-9) return setError(`Only ${pos.contracts} contract${pos.contracts === 1 ? " is" : "s are"} open.`);
    if (!(f >= 0)) return setError("Fees can't be negative.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today()) return setError("Enter a trade date that isn't in the future.");
    const fee = f ? { fees: f } : {};

    if (mode.kind === "open") {
      const sym = normalizeSymbol(underlying);
      const k = num(strike);
      const p = num(premium);
      if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(sym)) return setError("Enter the underlying ticker, e.g. NVDA.");
      if (!(k > 0)) return setError("Enter the strike price.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return setError("Enter the expiration date.");
      if (expiry < date) return setError("Expiration can't be before the trade date.");
      if (!(p >= 0)) return setError("Enter the premium per share (e.g. 2.35).");
      onSave([{ kind: "option", underlying: sym, optionType, strike: k, expiry, action: direction, contracts: n, premium: p, ...fee, date }]);
      return onClose();
    }

    const ref = { underlying: pos!.underlying, optionType: pos!.optionType, strike: pos!.strike, expiry: pos!.expiry };
    if (mode.kind === "close") {
      const p = num(premium);
      if (!(p >= 0)) return setError("Enter the closing price per share.");
      onSave([{ kind: "option", ...ref, action: closeAction, contracts: n, premium: p, ...fee, date }]);
    } else if (mode.kind === "expire") {
      onSave([{ kind: "option", ...ref, action: "expire", contracts: n, premium: 0, date }]);
    } else if (mode.kind === "assign") {
      onSave([{ kind: "option", ...ref, action: settleAction, contracts: n, premium: 0, ...fee, date }]);
    } else {
      const p = num(premium);
      const k2 = num(newStrike);
      const p2 = num(newPremium);
      if (!(p >= 0)) return setError("Enter the price you closed the old contract at.");
      if (!(k2 > 0)) return setError("Enter the new strike.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(newExpiry) || newExpiry < date) return setError("Enter the new expiration (after the trade date).");
      if (!(p2 >= 0)) return setError("Enter the new contract's premium.");
      const group = newId();
      onSave([
        { kind: "option", ...ref, action: closeAction, contracts: n, premium: p, ...fee, date, rollGroup: group },
        {
          kind: "option",
          underlying: ref.underlying,
          optionType: ref.optionType,
          strike: k2,
          expiry: newExpiry,
          action: isShort ? "sto" : "bto",
          contracts: n,
          premium: p2,
          date,
          rollGroup: group,
        },
      ]);
    }
    onClose();
  };

  // Live previews
  const rollNet =
    mode.kind === "roll" && n > 0 && num(premium) >= 0 && num(newPremium) >= 0
      ? (isShort ? num(newPremium) - num(premium) : num(premium) - num(newPremium)) * MULTIPLIER * n
      : NaN;
  const settlePreview =
    mode.kind === "assign" && pos && n > 0
      ? (() => {
          const buys = (isShort && pos.optionType === "put") || (!isShort && pos.optionType === "call");
          const adj = isShort ? pos.avgPremium : -pos.avgPremium;
          const price = buys ? pos.strike - adj : pos.strike + adj;
          return `You ${buys ? "buy" : "sell"} ${n * MULTIPLIER} ${pos.underlying} at $${pos.strike} — with the premium folded in, an effective ${formatCurrency(price)}/share. This is added to your trades automatically.`;
        })()
      : null;

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5 shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-[color:var(--color-text)]">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
            ✕
          </button>
        </div>

        <div className="grid gap-3">
          {mode.kind === "open" && (
            <>
              <Toggle value={direction} options={[["sto", "Sell to open"], ["bto", "Buy to open"]]} onChange={setDirection} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Underlying</label>
                  <input value={underlying} onChange={(e) => setUnderlying(e.target.value.toUpperCase())} placeholder="NVDA" className={field} />
                </div>
                <div>
                  <label className={label}>Type</label>
                  <Toggle value={optionType} options={[["put", "Put"], ["call", "Call"]]} onChange={setOptionType} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Strike</label>
                  <input value={strike} onChange={(e) => setStrike(e.target.value)} inputMode="decimal" placeholder="150" className={field} />
                </div>
                <div>
                  <label className={label}>Expiration</label>
                  <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className={field} />
                </div>
              </div>
            </>
          )}

          {pos && (
            <p className="rounded-lg bg-[color:var(--color-bg)] px-3 py-2 text-xs text-[color:var(--color-muted)]">
              {pos.side === "short" ? "Short" : "Long"} {pos.contracts} contract{pos.contracts === 1 ? "" : "s"} · avg premium{" "}
              {formatCurrency(pos.avgPremium)}/share · opened {pos.openedDate}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Contracts</label>
              <input value={contracts} onChange={(e) => setContracts(e.target.value)} inputMode="decimal" className={field} />
            </div>
            {(mode.kind === "open" || mode.kind === "close" || mode.kind === "roll") && (
              <div>
                <label className={label}>
                  {mode.kind === "open" ? "Premium / share" : mode.kind === "close" ? `${isShort ? "Paid" : "Received"} / share` : `Close old @ / share`}
                </label>
                <input value={premium} onChange={(e) => setPremium(e.target.value)} inputMode="decimal" placeholder="2.35" className={field} />
              </div>
            )}
          </div>

          {mode.kind === "roll" && (
            <>
              <p className="text-xs font-semibold text-[color:var(--color-text)]">New contract ({isShort ? "sell to open" : "buy to open"})</p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={label}>Strike</label>
                  <input value={newStrike} onChange={(e) => setNewStrike(e.target.value)} inputMode="decimal" className={field} />
                </div>
                <div className="col-span-2">
                  <label className={label}>Expiration</label>
                  <input type="date" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} className={field} />
                </div>
              </div>
              <div>
                <label className={label}>New premium / share</label>
                <input value={newPremium} onChange={(e) => setNewPremium(e.target.value)} inputMode="decimal" placeholder="3.10" className={field} />
              </div>
              {Number.isFinite(rollNet) && (
                <p className={`text-xs font-medium ${rollNet >= 0 ? "text-[color:var(--color-up)]" : "text-[color:var(--color-down)]"}`}>
                  Roll for a net {rollNet >= 0 ? "credit" : "debit"} of {formatCurrency(Math.abs(rollNet))}
                </p>
              )}
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label}>Trade date</label>
              <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} className={field} />
            </div>
            {mode.kind !== "expire" && (
              <div>
                <label className={label}>
                  Fees <span className="font-normal text-[color:var(--color-faint)]">(optional)</span>
                </label>
                <input value={fees} onChange={(e) => setFees(e.target.value)} inputMode="decimal" placeholder="0.00" className={field} />
              </div>
            )}
          </div>

          {settlePreview && <p className="rounded-lg bg-[color:var(--color-bg)] px-3 py-2 text-xs text-[color:var(--color-muted)]">{settlePreview}</p>}
          {mode.kind === "expire" && (
            <p className="rounded-lg bg-[color:var(--color-bg)] px-3 py-2 text-xs text-[color:var(--color-muted)]">
              Closes the contracts at $0 — {isShort ? "you keep the premium you collected" : "the premium you paid is the loss"}.
            </p>
          )}

          {error && (
            <p role="alert" className="text-xs text-[color:var(--color-down)]">
              {error}
            </p>
          )}

          <button
            onClick={save}
            className="mt-1 w-full rounded-lg bg-[color:var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-[color:var(--color-brand-ink)] transition-opacity hover:opacity-90"
          >
            {mode.kind === "open" ? "Add option trade" : mode.kind === "roll" ? "Save roll" : "Save"}
          </button>
          <p className="text-center text-[11px] text-[color:var(--color-faint)]">
            Premiums are per share (1 contract = {MULTIPLIER} shares). Saved in this browser (and your account, if signed in).
          </p>
        </div>
      </div>
    </div>
  );
}
