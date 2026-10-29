"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { usePortfolioAnalytics } from "@/hooks/usePortfolioAnalytics";
import type { PortfolioAnalytics } from "@/lib/portfolio/analytics";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { DemoBadge } from "@/components/ui/DemoBadge";
import { formatDate } from "@/lib/format";
import { ScoreRing } from "./ScoreRing";
import {
  COMPONENT_INFO,
  METHOD_NOTE,
  METRIC_INFO,
  fmtNum,
  fmtPct,
  metricTone,
  metricValue,
  type MetricKey,
} from "./metrics";

const card =
  "rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)]/40 p-4 sm:p-5";
const h2 = "text-sm font-semibold text-[color:var(--color-text)]";

/** Option B: the full Analysis tab. */
export function AnalysisView() {
  const { holdings, ready } = usePortfolio();
  const { analytics, pendingHistory, covered } = usePortfolioAnalytics(holdings);

  if (ready && holdings.length === 0) {
    return (
      <Shell>
        <p className={`${card} text-sm text-[color:var(--color-muted)]`}>
          Add holdings on the <Link href="/" className="text-[color:var(--color-brand-text)] hover:underline">Portfolio</Link> tab
          to see your diversification score and risk ratios.
        </p>
      </Shell>
    );
  }
  if (!analytics) {
    return (
      <Shell>
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-2xl bg-[color:var(--color-surface)]" />
          ))}
        </div>
      </Shell>
    );
  }

  const historyReady = analytics.portfolio !== null;
  return (
    <Shell>
      {!historyReady && (
        <p className="mb-4 rounded-xl border border-[color:var(--color-warn)]/40 bg-[color:var(--color-warn-soft)] px-3 py-2 text-xs text-[color:var(--color-text)]">
          Loading a year of price history{pendingHistory.length ? ` — ${pendingHistory.length} of ${covered + 1} still coming` : ""}.
          The free data plan delivers ~8 symbols a minute; ratios and correlations appear as soon as it&apos;s complete.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ScoreCard a={analytics} />
        <GrowthCard a={analytics} />
      </div>

      <RatiosCard a={analytics} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <AllocationCard a={analytics} />
        <RiskCard a={analytics} />
      </div>

      {analytics.correlation.symbols.length >= 2 && <CorrelationCard a={analytics} />}

      <p className="mt-6 text-[11px] leading-relaxed text-[color:var(--color-faint)]">{METHOD_NOTE}</p>
      <Disclaimer className="mt-1" />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--color-text)]">Analysis</h1>
          <p className="mt-1 text-sm text-[color:var(--color-muted)]">
            How diversified you are, how much risk you&apos;re taking for your return, and where that risk comes from.
          </p>
        </div>
        <DemoBadge />
      </div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ScoreCard({ a }: { a: PortfolioAnalytics }) {
  const d = a.diversification;
  const rows: { label: string; value: number | null; text: string }[] = [
    { label: COMPONENT_INFO.positions.label, value: d.components.positions, text: COMPONENT_INFO.positions.describe(d.effectivePositions) },
    { label: COMPONENT_INFO.sectors.label, value: d.components.sectors, text: COMPONENT_INFO.sectors.describe(d.effectiveSectors) },
    { label: COMPONENT_INFO.correlation.label, value: d.components.correlation, text: COMPONENT_INFO.correlation.describe(d.avgCorrelation) },
  ];
  return (
    <section className={card}>
      <h2 className={h2}>Diversification score</h2>
      <div className="mt-3 flex items-center gap-4">
        <ScoreRing score={d.score} size={104} label={d.label} />
        <div>
          <p className="text-lg font-semibold text-[color:var(--color-text)]">{d.label}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-[color:var(--color-muted)]">
            Blends how spread out your money is across positions and sectors with how independently your holdings move.
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[color:var(--color-text)]">{r.label}</span>
              <span className="tnum text-[color:var(--color-muted)]">{r.value === null ? "—" : `${Math.round(r.value * 100)}/100`}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[color:var(--color-border)]">
              <div
                className="h-full rounded-full bg-[color:var(--color-brand)] transition-[width] duration-500"
                style={{ width: `${Math.round((r.value ?? 0) * 100)}%` }}
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[color:var(--color-faint)]">{r.text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function GrowthCard({ a }: { a: PortfolioAnalytics }) {
  const pts = a.growth;
  const [hover, setHover] = useState<number | null>(null);
  const geom = useMemo(() => {
    if (pts.length < 2) return null;
    const W = 600;
    const H = 220;
    const vals = pts.flatMap((p) => [p.portfolio, p.benchmark]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const x = (i: number) => (i / (pts.length - 1)) * W;
    const y = (v: number) => 10 + (1 - (v - min) / span) * (H - 20);
    const line = (k: "portfolio" | "benchmark") =>
      pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(" ");
    return { W, H, x, y, you: line("portfolio"), bench: line("benchmark"), y100: y(100) };
  }, [pts]);
  const last = pts[pts.length - 1];
  const shown = hover !== null ? pts[hover] : last;

  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={h2}>Past year: your holdings vs the S&amp;P 500</h2>
        {shown && (
          <span className="text-[11px] text-[color:var(--color-faint)]">
            {hover !== null ? formatDate(shown.t) : "Growth of $100"}
          </span>
        )}
      </div>
      {shown && (
        <div className="mt-2 flex gap-5 text-sm">
          <span>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[color:var(--color-brand)]" />
            You <span className="tnum font-semibold text-[color:var(--color-text)]">${shown.portfolio.toFixed(0)}</span>
          </span>
          <span>
            <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[color:var(--color-muted)]" />
            S&amp;P 500 <span className="tnum font-semibold text-[color:var(--color-text)]">${shown.benchmark.toFixed(0)}</span>
          </span>
        </div>
      )}
      {geom ? (
        <svg
          viewBox={`0 0 ${geom.W} ${geom.H}`}
          className="mt-2 h-56 w-full touch-none"
          preserveAspectRatio="none"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (pts.length - 1)));
          }}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={`Growth of $100 over the past year: your holdings ${last ? `$${last.portfolio.toFixed(0)}` : ""}, S&P 500 ${last ? `$${last.benchmark.toFixed(0)}` : ""}`}
        >
          <line x1="0" x2={geom.W} y1={geom.y100} y2={geom.y100} stroke="var(--color-border)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <path d={geom.bench} fill="none" stroke="var(--color-muted)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.8" />
          <path d={geom.you} fill="none" stroke="var(--color-brand-text)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {hover !== null && (
            <line x1={geom.x(hover)} x2={geom.x(hover)} y1="0" y2={geom.H} stroke="var(--color-faint)" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
      ) : (
        <div className="mt-2 grid h-56 place-items-center text-sm text-[color:var(--color-muted)]">Loading price history…</div>
      )}
    </section>
  );
}

const RATIO_KEYS: MetricKey[] = ["annualReturn", "sharpe", "sortino", "volatility", "maxDrawdown", "beta"];

function RatiosCard({ a }: { a: PortfolioAnalytics }) {
  const val = (key: MetricKey, who: "you" | "bench") => {
    if (key === "beta") return who === "you" ? a.beta : 1;
    const s = who === "you" ? a.portfolio : a.benchmark;
    return s ? s[key] : NaN;
  };
  return (
    <section className={`${card} mt-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={h2}>Risk &amp; return</h2>
        <span className="text-[11px] text-[color:var(--color-faint)]">You vs the S&amp;P 500, past year</span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {RATIO_KEYS.map((key) => {
          const you = val(key, "you");
          const tone = metricTone(key, you);
          return (
            <div key={key} className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-medium text-[color:var(--color-muted)]">{METRIC_INFO[key].label}</p>
                <p className="text-[11px] text-[color:var(--color-faint)]">
                  S&amp;P <span className="tnum">{metricValue(key, val(key, "bench"))}</span>
                </p>
              </div>
              <p
                className={`tnum mt-0.5 text-2xl font-semibold ${
                  tone === "up" ? "text-[color:var(--color-up)]" : tone === "down" ? "text-[color:var(--color-down)]" : "text-[color:var(--color-text)]"
                }`}
              >
                {metricValue(key, you)}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-[color:var(--color-faint)]">{METRIC_INFO[key].long}</p>
            </div>
          );
        })}
      </div>
      {Number.isFinite(a.benchmarkCorrelation) && (
        <p className="mt-3 text-xs text-[color:var(--color-muted)]">
          Correlation with the S&amp;P 500: <span className="tnum font-medium text-[color:var(--color-text)]">{fmtNum(a.benchmarkCorrelation)}</span>{" "}
          — {a.benchmarkCorrelation > 0.8 ? "your portfolio has mostly moved with the market." : a.benchmarkCorrelation > 0.5 ? "your portfolio partly follows the market and partly does its own thing." : "your portfolio has mostly moved independently of the market."}
        </p>
      )}
    </section>
  );
}

function Bar({ label, weight, sub }: { label: string; weight: number; sub?: string }) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="tnum font-medium text-[color:var(--color-text)]">{label}</span>
        <span className="tnum text-[color:var(--color-muted)]">
          {fmtPct(weight)}
          {sub ? <span className="text-[color:var(--color-faint)]"> {sub}</span> : null}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[color:var(--color-border)]">
        <div className="h-full rounded-full bg-[color:var(--color-brand)]" style={{ width: `${Math.max(1, weight * 100)}%` }} />
      </div>
    </div>
  );
}

function AllocationCard({ a }: { a: PortfolioAnalytics }) {
  return (
    <section className={card}>
      <h2 className={h2}>Allocation</h2>
      <p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-[color:var(--color-faint)]">By sector</p>
      <div className="mt-2 space-y-2.5">
        {a.diversification.sectorWeights.map((s) => (
          <Bar key={s.sector} label={s.sector} weight={s.weight} />
        ))}
      </div>
      <p className="mt-5 text-[11px] font-medium uppercase tracking-wide text-[color:var(--color-faint)]">By holding</p>
      <div className="mt-2 space-y-2.5">
        {a.holdings.slice(0, 12).map((h) => (
          <Bar key={h.symbol} label={h.symbol} weight={h.weight} />
        ))}
        {a.holdings.length > 12 && (
          <p className="text-[11px] text-[color:var(--color-faint)]">+ {a.holdings.length - 12} smaller positions</p>
        )}
      </div>
    </section>
  );
}

function RiskCard({ a }: { a: PortfolioAnalytics }) {
  const haveRisk = a.holdings.some((h) => Number.isFinite(h.riskShare));
  const outsized = a.holdings.find((h) => h.riskShare > h.weight * 1.25 && h.riskShare > 0.15);
  return (
    <section className={card}>
      <h2 className={h2}>Where your risk comes from</h2>
      <p className="mt-1 text-[11px] leading-snug text-[color:var(--color-faint)]">
        A holding&apos;s share of the portfolio&apos;s ups and downs can be bigger than its share of the money — volatile
        holdings that move together count for more.
      </p>
      {haveRisk ? (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[360px] text-xs">
              <thead>
                <tr className="text-left text-[color:var(--color-faint)]">
                  <th className="pb-2 font-medium">Holding</th>
                  <th className="pb-2 text-right font-medium">Money</th>
                  <th className="pb-2 text-right font-medium">Risk</th>
                  <th className="pb-2 text-right font-medium">Volatility</th>
                  <th className="pb-2 text-right font-medium">Beta</th>
                </tr>
              </thead>
              <tbody>
                {a.holdings.map((h) => {
                  const heavy = h.riskShare > h.weight * 1.25 && h.riskShare > 0.1;
                  return (
                    <tr key={h.symbol} className="border-t border-[color:var(--color-border-soft)]">
                      <td className="py-1.5">
                        <Link href={`/holdings/${h.symbol}`} className="tnum font-semibold text-[color:var(--color-text)] hover:underline">
                          {h.symbol}
                        </Link>
                      </td>
                      <td className="tnum py-1.5 text-right text-[color:var(--color-muted)]">{fmtPct(h.weight)}</td>
                      <td className={`tnum py-1.5 text-right font-medium ${heavy ? "text-[color:var(--color-warn)]" : "text-[color:var(--color-text)]"}`}>
                        {fmtPct(h.riskShare)}
                      </td>
                      <td className="tnum py-1.5 text-right text-[color:var(--color-muted)]">{fmtPct(h.volatility, 0)}</td>
                      <td className="tnum py-1.5 text-right text-[color:var(--color-muted)]">{fmtNum(h.beta)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {outsized && (
            <p className="mt-3 text-xs text-[color:var(--color-muted)]">
              <span className="tnum font-semibold text-[color:var(--color-warn)]">{outsized.symbol}</span> is{" "}
              {fmtPct(outsized.weight, 0)} of your money but about {fmtPct(outsized.riskShare, 0)} of your portfolio&apos;s
              swings.
            </p>
          )}
        </>
      ) : (
        <p className="mt-3 text-xs text-[color:var(--color-muted)]">Appears once a year of price history has loaded.</p>
      )}
    </section>
  );
}

function corrColor(rho: number): string {
  if (!Number.isFinite(rho)) return "var(--color-surface)";
  // 0 → neutral surface, +1 → strong green (move together), negative → red (move opposite)
  const a = Math.min(1, Math.abs(rho));
  const pct = Math.round((0.08 + a * 0.55) * 100);
  // Theme-aware: mixes the current up/down color into transparency.
  return `color-mix(in srgb, var(${rho >= 0 ? "--color-up" : "--color-down"}) ${pct}%, transparent)`;
}

function CorrelationCard({ a }: { a: PortfolioAnalytics }) {
  const syms = a.correlation.symbols.slice(0, 12);
  const m = a.correlation.matrix;
  let pair: { a: string; b: string; rho: number } | null = null;
  for (let i = 0; i < syms.length; i++)
    for (let j = i + 1; j < syms.length; j++)
      if (Number.isFinite(m[i][j]) && (!pair || m[i][j] > pair.rho)) pair = { a: syms[i], b: syms[j], rho: m[i][j] };

  return (
    <section className={`${card} mt-4`}>
      <h2 className={h2}>Which holdings move together</h2>
      <p className="mt-1 text-[11px] leading-snug text-[color:var(--color-faint)]">
        Correlation of daily moves over the past year: 1.00 = always together, 0 = unrelated, negative = tend to move
        opposite. Holdings that move together add less diversification.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="border-separate border-spacing-1 text-[11px]">
          <thead>
            <tr>
              <th />
              {syms.map((s) => (
                <th key={s} className="tnum px-1 font-semibold text-[color:var(--color-muted)]">
                  {s}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {syms.map((r, i) => (
              <tr key={r}>
                <th className="tnum pr-2 text-right font-semibold text-[color:var(--color-muted)]">{r}</th>
                {syms.map((c, j) => (
                  <td
                    key={c}
                    title={`${r} & ${c}: ${fmtNum(m[i][j])}`}
                    className="tnum h-9 min-w-[44px] rounded text-center text-[color:var(--color-text)]"
                    style={{ background: corrColor(m[i][j]) }}
                  >
                    {fmtNum(m[i][j])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pair && (
        <p className="mt-3 text-xs text-[color:var(--color-muted)]">
          Most similar pair: <span className="tnum font-semibold text-[color:var(--color-text)]">{pair.a}</span> &amp;{" "}
          <span className="tnum font-semibold text-[color:var(--color-text)]">{pair.b}</span> ({fmtNum(pair.rho)}).
          {a.correlation.symbols.length > 12 ? " Showing your 12 largest holdings." : ""}
        </p>
      )}
    </section>
  );
}
