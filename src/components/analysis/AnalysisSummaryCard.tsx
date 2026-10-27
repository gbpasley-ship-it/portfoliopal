"use client";

import Link from "next/link";
import { usePortfolioAnalytics } from "@/hooks/usePortfolioAnalytics";
import type { Holding } from "@/lib/portfolio/types";
import { ScoreRing } from "./ScoreRing";
import { METRIC_INFO, fmtPct, metricTone, metricValue } from "./metrics";

/**
 * Compact dashboard teaser for the Analysis tab — the whole card links there.
 * `historyEnabled` holds back its year-of-history fetch while the portfolio
 * chart is still loading (both draw on the same free-tier budget).
 */
export function AnalysisSummaryCard({ holdings, historyEnabled = true }: { holdings: Holding[]; historyEnabled?: boolean }) {
  const { analytics } = usePortfolioAnalytics(holdings, { historyEnabled });
  const d = analytics?.diversification;
  const sharpe = analytics?.portfolio?.sharpe ?? NaN;
  const tone = metricTone("sharpe", sharpe);

  return (
    <Link
      href="/analysis"
      aria-label="Open portfolio analysis"
      className="group block rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)]/40 p-4 transition-colors hover:border-[color:var(--color-brand)]/50 hover:bg-[color:var(--color-surface-2)]/70"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[color:var(--color-text)]">Portfolio analysis</h2>
        <span className="text-xs text-[color:var(--color-muted)] transition-colors group-hover:text-[color:var(--color-brand)]">
          View analysis →
        </span>
      </div>

      {!d ? (
        <div className="mt-3 h-16 animate-pulse rounded-xl bg-[color:var(--color-surface)]" />
      ) : (
        <div className="mt-3 flex items-center gap-4">
          <ScoreRing score={d.score} size={64} label={d.label} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[color:var(--color-text)]">{d.label}</p>
            <p className="text-[11px] text-[color:var(--color-faint)]">Diversification score</p>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
              <span className="text-[color:var(--color-muted)]" title={METRIC_INFO.sharpe.long}>
                Sharpe{" "}
                <span
                  className={`tnum font-semibold ${
                    tone === "up" ? "text-[color:var(--color-up)]" : tone === "down" ? "text-[color:var(--color-down)]" : "text-[color:var(--color-text)]"
                  }`}
                >
                  {metricValue("sharpe", sharpe)}
                </span>
              </span>
              {d.largest && (
                <span className="text-[color:var(--color-muted)]">
                  Largest <span className="tnum font-semibold text-[color:var(--color-text)]">{d.largest.symbol} {fmtPct(d.largest.weight, 0)}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}
      <p className="mt-3 text-[10px] leading-snug text-[color:var(--color-faint)]">
        Risk, return &amp; diversification vs the S&amp;P 500 · informational, not advice
      </p>
    </Link>
  );
}
