"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useJson } from "@/hooks/useJson";
import type { EarningsResponse } from "@/lib/api-types";
import {
  UPCOMING_DAYS,
  buildEarningsCalendar,
  marketDate,
  relativeDay,
  timingLabel,
} from "@/lib/portfolio/earnings";
import { fmtPct } from "@/components/analysis/metrics";

const SHOW = 5;

const money = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toFixed(2)}`;
const shortDate = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const weekday = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });

/**
 * Dashboard card: earnings coming up for the user's holdings, and results
 * just reported vs consensus. Facts only — no read on what a result "means".
 */
export function EarningsCard({ symbols, weights }: { symbols: string[]; weights: Record<string, number> }) {
  const { data, loading } = useJson<EarningsResponse>(
    symbols.length ? `/api/earnings?symbols=${symbols.join(",")}` : null,
    { refreshMs: 30 * 60_000 },
  );
  const [today] = useState(() => marketDate(Date.now()));
  const [expanded, setExpanded] = useState(false);

  const { upcoming, recent } = useMemo(
    () => buildEarningsCalendar(data?.events ?? [], { today, weights }),
    [data, today, weights],
  );
  const shown = expanded ? upcoming : upcoming.slice(0, SHOW);

  return (
    <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)]/40 p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-[color:var(--color-text)]">Earnings calendar</h2>
        <span className="text-[11px] text-[color:var(--color-faint)]">Your holdings · next {UPCOMING_DAYS} days</span>
      </div>

      {loading && !data ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-lg bg-[color:var(--color-surface)]" />
          ))}
        </div>
      ) : upcoming.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[color:var(--color-border)] p-3 text-xs text-[color:var(--color-muted)]">
          None of your holdings report earnings in the next {UPCOMING_DAYS} days.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((e) => (
            <li key={`${e.symbol}-${e.date}`} className="flex items-center gap-3 rounded-lg px-1 py-1">
              <div className="w-11 shrink-0 rounded-md border border-[color:var(--color-border)] bg-[color:var(--color-surface)] py-0.5 text-center leading-tight">
                <p className="text-[9px] uppercase tracking-wide text-[color:var(--color-faint)]">{weekday(e.date)}</p>
                <p className="tnum text-[11px] font-semibold text-[color:var(--color-text)]">{shortDate(e.date)}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <Link href={`/holdings/${e.symbol}`} className="tnum font-semibold text-[color:var(--color-text)] hover:underline">
                    {e.symbol}
                  </Link>{" "}
                  <span className="text-xs text-[color:var(--color-muted)]">{timingLabel(e.hour)}</span>
                </p>
                <p className="text-[11px] text-[color:var(--color-faint)]">
                  {[
                    e.epsEstimate !== undefined ? `EPS est. ${money(e.epsEstimate)}` : null,
                    e.weight !== undefined ? `${fmtPct(e.weight, 0)} of portfolio` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Estimate not available"}
                </p>
              </div>
              <span
                className={`shrink-0 text-xs font-medium ${e.daysAway <= 2 ? "text-[color:var(--color-warn)]" : "text-[color:var(--color-muted)]"}`}
              >
                {relativeDay(e.daysAway)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {upcoming.length > SHOW && (
        <button onClick={() => setExpanded((v) => !v)} className="mt-2 text-xs text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]">
          {expanded ? "Show fewer" : `Show all ${upcoming.length}`}
        </button>
      )}

      {recent.length > 0 && (
        <>
          <h3 className="mt-4 text-[11px] font-medium uppercase tracking-wide text-[color:var(--color-faint)]">Recently reported</h3>
          <ul className="mt-1.5 space-y-1.5">
            {recent.map((e) => (
              <li key={`${e.symbol}-${e.date}`} className="flex items-center justify-between gap-3 text-xs">
                <span className="min-w-0 text-[color:var(--color-muted)]">
                  <Link href={`/holdings/${e.symbol}`} className="tnum font-semibold text-[color:var(--color-text)] hover:underline">
                    {e.symbol}
                  </Link>{" "}
                  {shortDate(e.date)} · EPS {money(e.epsActual!)}
                  {e.epsEstimate !== undefined ? ` vs ${money(e.epsEstimate)} est.` : ""}
                </span>
                {e.outcome && (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      e.outcome === "beat"
                        ? "bg-[color:var(--color-up-soft)] text-[color:var(--color-up)]"
                        : e.outcome === "missed"
                          ? "bg-[color:var(--color-down-soft)] text-[color:var(--color-down)]"
                          : "bg-[color:var(--color-surface)] text-[color:var(--color-muted)]"
                    }`}
                  >
                    {e.outcome === "in line" ? "In line" : `${e.outcome === "beat" ? "Beat" : "Missed"} by ${fmtPct(Math.abs(e.surprise!), 0)}`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="mt-3 text-[10px] leading-snug text-[color:var(--color-faint)]">
        Dates from company announcements and estimates from analyst consensus{data?.live ? " (via Finnhub)" : " (demo dates)"};
        dates can move. Beat/missed compares reported EPS to the estimate only.
      </p>
    </section>
  );
}
