"use client";

import Link from "next/link";
import { usePortfolioAnalytics } from "@/hooks/usePortfolioAnalytics";
import type { Holding } from "@/lib/portfolio/types";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { ScoreRing } from "./ScoreRing";
import { METRIC_INFO, fmtPct, metricTone, metricValue, type MetricKey } from "./metrics";

const TILES: MetricKey[] = ["sharpe", "volatility", "maxDrawdown", "beta"];

/** Option A: compact health summary for the dashboard's right rail. */
export function PortfolioHealthCard({ holdings }: { holdings: Holding[] }) {
  const { analytics, pendingHistory, covered } = usePortfolioAnalytics(holdings);

  return (
    <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)]/40 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[color:var(--color-text)]">Portfolio health</h2>
        <Link href="/analysis" className="text-xs text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]">
          Full analysis →
        </Link>
      </div>

      {!analytics ? (
        <div className="h-40 animate-pulse rounded-xl bg-[color:var(--color-surface)]" />
      ) : (
        <>
          <div className="flex items-center gap-4">
            <ScoreRing score={analytics.diversification.score} size={84} label={analytics.diversification.label} />
            <div className="min-w-0">
              <p className="text-xs text-[color:var(--color-faint)]">Diversification</p>
              <p className="text-base font-semibold text-[color:var(--color-text)]">{analytics.diversification.label}</p>
              {analytics.diversification.largest && covered > 1 && (
                <p className="mt-0.5 text-xs text-[color:var(--color-muted)]">
                  Largest position: <span className="tnum font-medium">{analytics.diversification.largest.symbol}</span>{" "}
                  at {fmtPct(analytics.diversification.largest.weight, 0)}
                </p>
              )}
            </div>
          </div>

          {analytics.portfolio ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              {TILES.map((key) => {
                const v = key === "beta" ? analytics.beta : analytics.portfolio![key];
                const tone = metricTone(key, v);
                return (
                  <div
                    key={key}
                    title={METRIC_INFO[key].long}
                    className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-3 py-2"
                  >
                    <p className="text-[11px] text-[color:var(--color-faint)]">{METRIC_INFO[key].label}</p>
                    <p
                      className={`tnum text-lg font-semibold ${
                        tone === "up"
                          ? "text-[color:var(--color-up)]"
                          : tone === "down"
                            ? "text-[color:var(--color-down)]"
                            : "text-[color:var(--color-text)]"
                      }`}
                    >
                      {metricValue(key, v)}
                    </p>
                    <p className="text-[10px] leading-tight text-[color:var(--color-faint)]">{METRIC_INFO[key].short}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-[color:var(--color-border)] p-3 text-xs text-[color:var(--color-muted)]">
              Loading a year of price history for the risk ratios
              {pendingHistory.length ? ` (${pendingHistory.length} still loading — free data plan)` : ""}…
            </p>
          )}
          <p className="mt-3 text-[10px] leading-snug text-[color:var(--color-faint)]">
            Past year, current holdings, vs the S&amp;P 500. Hover a number for what it means.
          </p>
        </>
      )}
      <Disclaimer className="mt-3" />
    </section>
  );
}
