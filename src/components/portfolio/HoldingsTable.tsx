"use client";

import { useRouter } from "next/navigation";
import type { Candle } from "@/lib/market/types";
import type { Position } from "@/lib/portfolio/types";
import { formatCurrency, formatShares, formatSignedPercent } from "@/lib/format";
import { Delta } from "@/components/ui/Delta";
import { Sparkline } from "@/components/ui/Sparkline";

export function HoldingsTable({
  positions,
  candles,
  onRemoveSymbol,
}: {
  positions: Position[];
  candles: Record<string, Candle[]>;
  onRemoveSymbol?: (symbol: string) => void;
}) {
  const router = useRouter();

  return (
    <div className="overflow-hidden rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)]">
      <div className="hidden grid-cols-[1.6fr_1fr_1fr_1.1fr_1.1fr_auto] gap-3 border-b border-[color:var(--color-border)] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--color-faint)] sm:grid">
        <span>Holding</span>
        <span className="text-right">Price</span>
        <span className="text-right">Today</span>
        <span className="text-right">Mkt value</span>
        <span className="text-right">Total P&amp;L</span>
        <span className="w-20 text-right">Trend</span>
      </div>
      <ul>
        {positions.map((p) => (
          <li
            key={p.symbol}
            onClick={() => router.push(`/holdings/${p.symbol}`)}
            className="group grid cursor-pointer grid-cols-2 items-center gap-2 border-b border-[color:var(--color-border-soft)] px-4 py-3 last:border-b-0 hover:bg-[color:var(--color-surface-2)] sm:grid-cols-[1.6fr_1fr_1fr_1.1fr_1.1fr_auto] sm:gap-3"
          >
            {/* Name */}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="tnum text-sm font-semibold text-[color:var(--color-text)]">
                  {p.symbol}
                </span>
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
              <div className="truncate text-xs text-[color:var(--color-muted)]">
                {p.name ?? `${formatShares(p.shares)} shares`}
              </div>
            </div>

            {/* Price */}
            <div className="tnum text-right text-sm text-[color:var(--color-text)]">
              {formatCurrency(p.price)}
            </div>

            {/* Today */}
            <div className="text-right text-sm">
              <Delta pct={p.dayChangePct} />
            </div>

            {/* Market value */}
            <div className="tnum hidden text-right text-sm text-[color:var(--color-text)] sm:block">
              {formatCurrency(p.marketValue)}
            </div>

            {/* Total P&L */}
            <div className="hidden text-right text-sm sm:block">
              <div>
                <Delta value={p.unrealizedPL} />
              </div>
              <div className="tnum text-xs text-[color:var(--color-muted)]">
                {formatSignedPercent(p.unrealizedPLPct)}
              </div>
            </div>

            {/* Sparkline */}
            <div className="hidden justify-end sm:flex">
              <Sparkline candles={candles[p.symbol]} positive={p.dayChangePct >= 0} />
            </div>

            {/* Mobile secondary row */}
            <div className="col-span-2 flex items-center justify-between text-xs text-[color:var(--color-muted)] sm:hidden">
              <span className="tnum">{formatCurrency(p.marketValue)}</span>
              <Delta value={p.unrealizedPL} pct={p.unrealizedPLPct} className="text-xs" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
