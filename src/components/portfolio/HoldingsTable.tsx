"use client";

import { useRouter } from "next/navigation";
import type { PortfolioSummary, Position } from "@/lib/portfolio/types";
import { formatCurrency, formatShares, formatSignedPercent } from "@/lib/format";
import { fmtPct } from "@/components/analysis/metrics";
import { Delta } from "@/components/ui/Delta";
import { KIND_NOTE, instrumentKind } from "@/lib/market/instruments";

/** A holding's next earnings date, when it's within the calendar window. */
export interface NextEarnings {
  date: string;
  daysAway: number;
}

/**
 * The line under a ticker: its name — or, when Perch has no price for it, why
 * (crypto and non-US listings have no source yet; anything else wasn't found).
 * Mutual funds say they price once a day.
 */
function HoldingSubtitle({ position: p }: { position: Position }) {
  const kind = instrumentKind(p.symbol);
  if (!Number.isFinite(p.price)) {
    const why = kind === "crypto" || kind === "foreign" ? KIND_NOTE[kind] : "No price found for this ticker";
    return (
      <div className="text-xs leading-snug text-[color:var(--color-warn)]" title={why ?? undefined}>
        {why}
      </div>
    );
  }
  const name = p.name ?? `${formatShares(p.shares)} shares`;
  return (
    <div className="truncate text-xs text-[color:var(--color-muted)]" title={kind === "fund" ? KIND_NOTE.fund ?? undefined : undefined}>
      {name}
      {kind === "fund" ? " · daily price" : ""}
    </div>
  );
}

const shortDate = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "numeric", day: "numeric", timeZone: "UTC" });

const COLS = "sm:grid-cols-[1.3fr_1fr_0.9fr_1.1fr_1.4fr_1.1fr_0.8fr]";

export function HoldingsTable({
  positions,
  nextEarnings = {},
  summary,
  onRemoveSymbol,
}: {
  positions: Position[];
  nextEarnings?: Record<string, NextEarnings>;
  /** totals for the footer row (omit for no totals row) */
  summary?: PortfolioSummary;
  onRemoveSymbol?: (symbol: string) => void;
}) {
  const router = useRouter();
  const largest = positions.reduce<Position | null>(
    (a, p) => (Number.isFinite(p.marketValue) && (!a || p.marketValue > a.marketValue) ? p : a),
    null,
  );

  return (
    <div className="overflow-hidden rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)]">
      <div className={`hidden gap-3 border-b border-[color:var(--color-border)] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--color-muted)] sm:grid ${COLS}`}>
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Day</span>
        <span className="text-right">Value</span>
        <span>Weight</span>
        <span className="text-right">P&amp;L</span>
        <span className="text-right">Next</span>
      </div>
      <ul>
        {positions.map((p) => {
          const next = nextEarnings[p.symbol];
          return (
            <li
              key={p.symbol}
              onClick={() => router.push(`/holdings/${p.symbol}`)}
              className={`group grid cursor-pointer grid-cols-2 items-center gap-2 border-b border-[color:var(--color-border-soft)] px-4 py-2.5 last:border-b-0 hover:bg-[color:var(--color-surface-2)] sm:gap-3 ${COLS}`}
            >
              {/* Symbol */}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="tnum text-sm font-semibold text-[color:var(--color-text)]">{p.symbol}</span>
                  {onRemoveSymbol && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveSymbol(p.symbol);
                      }}
                      aria-label={`Remove ${p.symbol}`}
                      className="hidden text-[color:var(--color-faint)] opacity-0 transition-opacity hover:text-[color:var(--color-down)] group-hover:opacity-100 sm:inline"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <HoldingSubtitle position={p} />
              </div>

              {/* Last */}
              <div className="tnum text-right text-[13px] text-[color:var(--color-text)]">{formatCurrency(p.price)}</div>

              {/* Day */}
              <div className="text-right text-[13px]">
                <Delta pct={p.dayChangePct} />
              </div>

              {/* Value */}
              <div className="tnum hidden text-right text-[13px] text-[color:var(--color-text)] sm:block">{formatCurrency(p.marketValue)}</div>

              {/* Weight */}
              <div className="hidden items-center gap-2 sm:flex">
                <span className="h-1.5 w-full max-w-[110px] overflow-hidden rounded-full bg-[color:var(--color-border)]" aria-hidden="true">
                  <span
                    className="block h-1.5 rounded-full"
                    style={{
                      width: `${Number.isFinite(p.weight) ? Math.min(100, p.weight * 100) : 0}%`,
                      background: p === largest ? "var(--color-brand)" : "var(--color-faint)",
                    }}
                  />
                </span>
                <span className="tnum text-xs text-[color:var(--color-muted)]">{Number.isFinite(p.weight) ? fmtPct(p.weight, 0) : "—"}</span>
              </div>

              {/* P&L */}
              <div className="hidden text-right text-[13px] sm:block">
                <Delta value={p.unrealizedPL} />
                <div className="tnum text-[11px] text-[color:var(--color-muted)]">{formatSignedPercent(p.unrealizedPLPct)}</div>
              </div>

              {/* Next earnings */}
              <div className="tnum hidden text-right text-xs sm:block">
                {next ? (
                  <span
                    className={next.daysAway <= 7 ? "text-[color:var(--color-brand-text)]" : "text-[color:var(--color-muted)]"}
                    title={`Earnings in ${next.daysAway} day${next.daysAway === 1 ? "" : "s"}`}
                  >
                    ER {shortDate(next.date)}
                  </span>
                ) : (
                  <span className="text-[color:var(--color-faint)]">—</span>
                )}
              </div>

              {/* Mobile secondary row */}
              <div className="col-span-2 flex items-center justify-between text-xs text-[color:var(--color-muted)] sm:hidden">
                <span className="tnum">
                  {formatCurrency(p.marketValue)}
                  {Number.isFinite(p.weight) ? ` · ${fmtPct(p.weight, 0)}` : ""}
                  {next ? ` · ER ${shortDate(next.date)}` : ""}
                </span>
                <Delta value={p.unrealizedPL} pct={p.unrealizedPLPct} className="text-xs" />
              </div>
            </li>
          );
        })}
      </ul>
      {summary && positions.length > 0 && <TotalsRow summary={summary} />}
    </div>
  );
}

/**
 * Footer row: the same totals as the summary strip (priced holdings only —
 * anything without a price is named, not silently counted as $0).
 */
function TotalsRow({ summary: s }: { summary: PortfolioSummary }) {
  const known = Number.isFinite(s.marketValue);
  const counted = s.positionsCount - s.unpriced.length;
  return (
    <div
      className={`grid grid-cols-2 items-center gap-2 border-t border-[color:var(--color-border)] bg-[color:var(--color-surface-2)] px-4 py-2.5 sm:gap-3 ${COLS}`}
      aria-label="Totals"
    >
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[color:var(--color-text)]">Total</div>
        <div className="truncate text-xs text-[color:var(--color-muted)]" title={s.unpriced.length ? `Leaves out ${s.unpriced.join(", ")} (no price)` : undefined}>
          {counted} holding{counted === 1 ? "" : "s"}
          {s.unpriced.length ? ` · excl. ${s.unpriced.join(", ")}` : ""}
        </div>
      </div>

      {/* Last: no meaningful total */}
      <div className="hidden sm:block" />

      {/* Day */}
      <div className="text-right text-[13px] font-semibold">
        {known ? (
          <>
            <Delta pct={s.dayChangePct} />
            <div className="hidden text-[11px] font-normal sm:block">
              <Delta value={s.dayChange} />
            </div>
          </>
        ) : (
          "—"
        )}
      </div>

      {/* Value */}
      <div className="tnum hidden text-right text-[13px] font-semibold text-[color:var(--color-text)] sm:block">
        {known ? formatCurrency(s.marketValue) : "—"}
      </div>

      {/* Weight */}
      <div className="tnum hidden text-xs text-[color:var(--color-muted)] sm:block">{known ? "100%" : "—"}</div>

      {/* P&L */}
      <div className="hidden text-right text-[13px] font-semibold sm:block">
        {known ? (
          <>
            <Delta value={s.unrealizedPL} />
            <div className="tnum text-[11px] font-normal text-[color:var(--color-muted)]">{formatSignedPercent(s.unrealizedPLPct)}</div>
          </>
        ) : (
          "—"
        )}
      </div>

      {/* Next */}
      <div className="hidden sm:block" />

      {/* Mobile secondary row */}
      <div className="col-span-2 flex items-center justify-between text-xs text-[color:var(--color-muted)] sm:hidden">
        <span className="tnum font-semibold text-[color:var(--color-text)]">{known ? formatCurrency(s.marketValue) : "—"}</span>
        {known && <Delta value={s.unrealizedPL} pct={s.unrealizedPLPct} className="text-xs" />}
      </div>
    </div>
  );
}
