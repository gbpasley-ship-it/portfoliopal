"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePortfolioAnalytics } from "@/hooks/usePortfolioAnalytics";
import type { Holding, PortfolioSummary, Position } from "@/lib/portfolio/types";
import { formatCurrency } from "@/lib/format";
import { Delta } from "@/components/ui/Delta";
import { fmtPct, metricValue } from "@/components/analysis/metrics";

/**
 * The home screen's numbers at a glance: value, today, unrealized, the
 * largest position, and diversification/Sharpe (which link to Analysis).
 * Stocks & ETFs only — options are valued separately.
 */
export function KpiStrip({
  summary,
  positions,
  holdings,
  hasQuotes,
  historyEnabled,
}: {
  summary: PortfolioSummary;
  positions: Position[];
  holdings: Holding[];
  hasQuotes: boolean;
  historyEnabled: boolean;
}) {
  const { analytics } = usePortfolioAnalytics(holdings, { historyEnabled });
  const priced = positions.filter((p) => Number.isFinite(p.marketValue));
  const largest = priced.length ? priced.reduce((a, b) => (b.marketValue > a.marketValue ? b : a)) : null;
  const score = analytics?.diversification?.score;
  const sharpe = analytics?.portfolio?.sharpe ?? NaN;

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-border)] sm:grid-cols-3 lg:grid-cols-5">
      <Kpi label="Value · stocks">{hasQuotes ? formatCurrency(summary.marketValue) : "—"}</Kpi>
      <Kpi label="Today">{hasQuotes ? <Delta value={summary.dayChange} pct={summary.dayChangePct} /> : "—"}</Kpi>
      <Kpi label="Unrealized">{hasQuotes ? <Delta value={summary.unrealizedPL} /> : "—"}</Kpi>
      <Kpi label="Top weight">
        {largest ? (
          <Link href={`/holdings/${largest.symbol}`} className="text-[color:var(--color-brand-text)] hover:underline">
            {largest.symbol} {fmtPct(largest.weight, 0)}
          </Link>
        ) : (
          "—"
        )}
      </Kpi>
      <Kpi label="Diversification · Sharpe" className="col-span-2 sm:col-span-1">
        <Link href="/analysis" className="hover:underline" title="Open portfolio analysis">
          {score !== undefined ? Math.round(score) : "—"} · {metricValue("sharpe", sharpe)}
        </Link>
      </Kpi>
    </div>
  );
}

function Kpi({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`bg-[color:var(--color-surface)] px-3.5 py-3 ${className}`}>
      <p className="text-[11px] uppercase tracking-[0.08em] text-[color:var(--color-muted)]">{label}</p>
      <p className="tnum mt-1 break-words text-lg font-semibold text-[color:var(--color-text)] sm:text-xl">{children}</p>
    </div>
  );
}
