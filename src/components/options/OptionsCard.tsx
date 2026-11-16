"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Quote } from "@/lib/market/types";
import type { CompanyProfile } from "@/lib/market/types";
import type { OptionTrade } from "@/lib/portfolio/types";
import {
  breakeven,
  contractLabel,
  moneyness,
  summarizeOptionIncome,
  valuePosition,
  type OptionPosition,
  type OptionsResult,
} from "@/lib/portfolio/options";
import { daysBetween, marketDate } from "@/lib/portfolio/earnings";
import { DATA_CHANGED_EVENT, loadOptionMarks, saveOptionMarks, type OptionMark } from "@/lib/portfolio/storage";
import { formatCurrency, formatRelativeTime } from "@/lib/format";
import { Delta } from "@/components/ui/Delta";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { OptionTradeDialog, type OptionDialogMode } from "./OptionTradeDialog";
import { PayoffDialog } from "./PayoffChart";

/**
 * Open option positions with honest valuation: intrinsic value from the live
 * stock price unless the user enters a current price ("mark"). Every value
 * says which it is. No free source provides live option prices.
 */
export function OptionsCard({
  options,
  optionTrades,
  quotes,
  profiles,
  onSave,
}: {
  options: OptionsResult;
  optionTrades: OptionTrade[];
  quotes: Record<string, Quote>;
  profiles: Record<string, CompanyProfile | null>;
  onSave: (trades: Omit<OptionTrade, "id">[]) => void;
}) {
  const [marks, setMarks] = useState<Record<string, OptionMark>>(() => loadOptionMarks());
  const [editingMark, setEditingMark] = useState<string | null>(null);
  const [markDraft, setMarkDraft] = useState("");
  const [dialog, setDialog] = useState<OptionDialogMode | null>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const [payoff, setPayoff] = useState<OptionPosition | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [today] = useState(() => marketDate(Date.now()));
  const [year] = useState(() => new Date().getFullYear());

  // marks can arrive from cloud sync (or another tab) after mount
  useEffect(() => {
    const reload = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source === "sync") setMarks(loadOptionMarks());
    };
    window.addEventListener(DATA_CHANGED_EVENT, reload);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, reload);
  }, []);

  const open = (m: OptionDialogMode) => {
    setMenu(null);
    setDialog(m);
    setDialogKey((k) => k + 1);
  };

  const rows = useMemo(
    () =>
      options.positions.map((p) => {
        const s = quotes[p.underlying]?.price ?? NaN;
        const mark = marks[p.key];
        const v = valuePosition(p, s, mark?.price);
        const dte = daysBetween(today, p.expiry);
        const ne = profiles[p.underlying]?.nextEarnings;
        const earningsBefore = typeof ne === "number" ? marketDate(ne) >= today && marketDate(ne) <= p.expiry : false;
        return { p, s, mark, v, dte, earningsBefore, earningsDate: ne };
      }),
    [options.positions, quotes, marks, today, profiles],
  );

  const income = summarizeOptionIncome(optionTrades, options.realized, year);
  const total = rows.reduce((sum, r) => sum + (Number.isFinite(r.v.marketValue) ? r.v.marketValue : 0), 0);
  const unrealized = rows.reduce((sum, r) => sum + (Number.isFinite(r.v.unrealized) ? r.v.unrealized : 0), 0);
  const atIntrinsic = rows.filter((r) => r.v.source === "intrinsic").length;

  const saveMark = useCallback(
    (key: string) => {
      const price = Number(markDraft);
      const next = { ...marks };
      if (markDraft.trim() === "") delete next[key];
      else if (Number.isFinite(price) && price >= 0) next[key] = { price, at: Date.now() };
      else return;
      setMarks(next);
      saveOptionMarks(next);
      setEditingMark(null);
    },
    [markDraft, marks],
  );

  const hasAny = rows.length > 0 || optionTrades.length > 0;

  return (
    <section className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[color:var(--color-text)]">
          Options <span className="text-[color:var(--color-faint)]">({rows.length})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {rows.length > 0 && (
            <span className="text-[color:var(--color-faint)]" title="Signed: long positions are assets, short positions are liabilities">
              Net value ≈ <span className="tnum font-medium text-[color:var(--color-text)]">{formatCurrency(total)}</span>
              {atIntrinsic > 0 && <span> ({atIntrinsic} at intrinsic only)</span>}
            </span>
          )}
          {hasAny && (
            <span className="text-[color:var(--color-faint)]">
              Premium collected {year}: <span className="tnum font-medium text-[color:var(--color-text)]">{formatCurrency(income.premiumCollected)}</span>
            </span>
          )}
          <button
            onClick={() => open({ kind: "open" })}
            className="rounded-lg border border-[color:var(--color-border)] px-3 py-1.5 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
          >
            + Option
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-[color:var(--color-border)] p-4 text-sm text-[color:var(--color-muted)]">
          No open option positions. Add calls or puts you&apos;ve bought or sold — Perch tracks premium, breakeven, expiry,
          rolls and assignment.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-[color:var(--color-border)]">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-[color:var(--color-border)] text-left text-[11px] uppercase tracking-wide text-[color:var(--color-faint)]">
                <th className="px-3 py-2 font-medium">Contract</th>
                <th className="px-3 py-2 text-right font-medium">Qty</th>
                <th className="px-3 py-2 text-right font-medium">Avg prem.</th>
                <th className="px-3 py-2 text-right font-medium">Expires</th>
                <th className="px-3 py-2 text-right font-medium">Stock</th>
                <th className="px-3 py-2 text-right font-medium">Breakeven</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
                <th className="px-3 py-2 text-right font-medium">P&amp;L</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, s, mark, v, dte, earningsBefore, earningsDate }) => {
                const m = moneyness(p.optionType, p.strike, s);
                return (
                  <tr key={`${p.key}|${p.side}`} className="border-b border-[color:var(--color-border-soft)] last:border-0 align-top">
                    <td className="px-3 py-2.5">
                      <Link href={`/holdings/${p.underlying}`} className="font-semibold text-[color:var(--color-text)] hover:underline">
                        {contractLabel(p)}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap gap-1 text-[10px]">
                        <span className={`rounded px-1 font-semibold ${p.side === "short" ? "bg-[color:var(--color-down-soft)] text-[color:var(--color-down)]" : "bg-[color:var(--color-up-soft)] text-[color:var(--color-up)]"}`}>
                          {p.side === "short" ? "SHORT" : "LONG"}
                        </span>
                        {m !== "—" && (
                          <span className={`rounded px-1 font-semibold ${m === "ITM" ? "bg-[color:var(--color-warn-soft)] text-[color:var(--color-warn)]" : "bg-[color:var(--color-surface-2)] text-[color:var(--color-muted)]"}`}>
                            {m}
                          </span>
                        )}
                        {earningsBefore && (
                          <span
                            className="rounded bg-[color:var(--color-warn-soft)] px-1 font-semibold text-[color:var(--color-warn)]"
                            title={`Earnings ~${new Date(earningsDate!).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, before this expires`}
                          >
                            EARNINGS BEFORE EXPIRY
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="tnum px-3 py-2.5 text-right text-[color:var(--color-text)]">{p.side === "short" ? `−${p.contracts}` : p.contracts}</td>
                    <td className="tnum px-3 py-2.5 text-right text-[color:var(--color-muted)]">{formatCurrency(p.avgPremium)}</td>
                    <td className="tnum px-3 py-2.5 text-right">
                      <span className={dte <= 7 ? "font-semibold text-[color:var(--color-warn)]" : "text-[color:var(--color-muted)]"}>
                        {dte < 0 ? "Expired?" : dte === 0 ? "Today" : `${dte}d`}
                      </span>
                    </td>
                    <td className="tnum px-3 py-2.5 text-right text-[color:var(--color-muted)]">{Number.isFinite(s) ? formatCurrency(s) : "—"}</td>
                    <td className="tnum px-3 py-2.5 text-right text-[color:var(--color-muted)]">{formatCurrency(breakeven(p))}</td>
                    <td className="tnum px-3 py-2.5 text-right">
                      {editingMark === p.key ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            autoFocus
                            value={markDraft}
                            onChange={(e) => setMarkDraft(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && saveMark(p.key)}
                            placeholder="price/sh"
                            aria-label={`Current option price for ${contractLabel(p)}`}
                            inputMode="decimal"
                            className="w-20 rounded border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-1.5 py-0.5 text-right text-xs"
                          />
                          <button onClick={() => saveMark(p.key)} className="text-xs font-semibold text-[color:var(--color-brand-text)]">
                            Set
                          </button>
                        </span>
                      ) : (
                        <button
                          onClick={() => {
                            setEditingMark(p.key);
                            setMarkDraft(mark ? String(mark.price) : "");
                          }}
                          className="text-right"
                          title="Click to enter the option's current price"
                        >
                          <span className="block text-[color:var(--color-text)]">{Number.isFinite(v.marketValue) ? formatCurrency(v.marketValue) : "—"}</span>
                          <span className="block text-[10px] text-[color:var(--color-faint)]">
                            {v.source === "mark" ? `your price ${formatCurrency(v.pricePerShare)} · ${formatRelativeTime(mark!.at)} ✎` : v.source === "intrinsic" ? "intrinsic only ✎" : "no price ✎"}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right text-sm">
                      {Number.isFinite(v.unrealized) ? <Delta value={v.unrealized} /> : <span className="text-[color:var(--color-faint)]">—</span>}
                    </td>
                    <td className="relative px-3 py-2.5 text-right">
                      <button
                        onClick={() => setMenu(menu === p.key + p.side ? null : p.key + p.side)}
                        aria-label={`Actions for ${contractLabel(p)}`}
                        className="rounded px-1.5 text-[color:var(--color-muted)] hover:bg-[color:var(--color-surface-2)] hover:text-[color:var(--color-text)]"
                      >
                        ⋯
                      </button>
                      {menu === p.key + p.side && (
                        <div className="absolute right-2 z-20 mt-1 w-44 overflow-hidden rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-elevated)] text-left text-xs shadow-xl">
                          {[
                            ["Payoff chart", () => (setMenu(null), setPayoff(p))],
                            ["Close position", () => open({ kind: "close", position: p })],
                            ["Roll", () => open({ kind: "roll", position: p })],
                            ["Mark expired", () => open({ kind: "expire", position: p })],
                            [p.side === "short" ? "Assigned" : "Exercised", () => open({ kind: "assign", position: p })],
                          ].map(([text, fn]) => (
                            <button key={text as string} onClick={fn as () => void} className="block w-full px-3 py-2 text-left text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]">
                              {text as string}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-[color:var(--color-faint)]">
          <span>
            Unrealized on options ≈ <Delta value={unrealized} className="text-xs" />
          </span>
          <span>
            Realized on options {year}: <Delta value={income.realized} className="text-xs" />
          </span>
          <span>
            Values use intrinsic value (stock price vs strike) unless you enter the option&apos;s current price — free data has no
            live option quotes. Not included in the portfolio value above.
          </span>
        </p>
      )}
      {rows.length > 0 && <Disclaimer className="mt-1" />}

      {dialog && <OptionTradeDialog key={dialogKey} mode={dialog} onSave={onSave} onClose={() => setDialog(null)} />}
      {payoff && <PayoffDialog position={payoff} underlyingPrice={quotes[payoff.underlying]?.price ?? NaN} onClose={() => setPayoff(null)} />}
    </section>
  );
}
