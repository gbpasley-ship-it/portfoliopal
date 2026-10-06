"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useJson } from "@/hooks/useJson";
import { useDebounce } from "@/hooks/useDebounce";
import type { CandlesResponse, NewsResponse, ProfilesResponse, QuotesResponse } from "@/lib/api-types";
import type { RangeKey } from "@/lib/market/types";
import { RANGE_CHANGE_LABEL } from "@/lib/market/ranges";
import { aggregatePositions } from "@/lib/portfolio/math";
import { insightEngine } from "@/lib/insights/engine";
import { formatCurrency, formatDate, formatShares } from "@/lib/format";
import type { SeriesPoint } from "@/lib/portfolio/types";
import { PerformanceChart } from "@/components/PerformanceChart";
import { TimeframeTabs } from "@/components/TimeframeTabs";
import { InsightsPanel } from "@/components/insights/InsightsPanel";
import { NewsList } from "@/components/news/NewsList";
import { AddHoldingDialog } from "@/components/portfolio/AddHoldingDialog";
import { Delta } from "@/components/ui/Delta";

export function HoldingDetail({ symbol }: { symbol: string }) {
  const sym = symbol.toUpperCase();
  const { holdings, ready, addHolding } = usePortfolio();
  const [range, setRange] = useState<RangeKey>("1D");
  const [scrub, setScrub] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [now] = useState(() => Date.now());

  const quotesState = useJson<QuotesResponse>(`/api/quote?symbol=${sym}`, { refreshMs: 60000 });
  const quotesReady = quotesState.data != null;
  const debouncedRange = useDebounce(range, 350);
  const candlesState = useJson<CandlesResponse>(
    quotesReady ? `/api/candles?symbol=${sym}&range=${debouncedRange}` : null,
    { refreshMs: 60000 },
  );
  const newsState = useJson<NewsResponse>(`/api/news?symbol=${sym}&limit=10`);
  const profileState = useJson<ProfilesResponse>(`/api/profile?symbol=${sym}`);

  const quote = quotesState.data?.quotes?.[sym];
  // Only candles for the range on screen (not the previous one while loading).
  const candles = useMemo(
    () => (candlesState.data?.range === debouncedRange ? (candlesState.data?.candles?.[sym] ?? []) : []),
    [candlesState.data, sym, debouncedRange],
  );
  const news = newsState.data?.articles;
  const profile = profileState.data?.profiles?.[sym] ?? null;

  const myLots = useMemo(
    () => holdings.filter((h) => h.symbol.toUpperCase() === sym),
    [holdings, sym],
  );

  const displayName = quote?.name ?? profile?.name;

  const position = useMemo(() => {
    if (myLots.length === 0 || !quote) return null;
    const name = quote.name ?? profile?.name;
    return aggregatePositions(myLots, { [sym]: quote }, name ? { [sym]: name } : {})[0];
  }, [myLots, quote, sym, profile]);

  const series: SeriesPoint[] = useMemo(
    () => candles.map((c) => ({ t: c.t, value: c.c })),
    [candles],
  );
  const windowChange =
    series.length >= 2 ? series[series.length - 1].value - series[0].value : 0;

  const insights = useMemo(() => {
    if (!position) return [];
    return insightEngine
      .generate({
        positions: [position],
        summary: {
          marketValue: position.marketValue,
          costBasis: position.costBasis,
          unrealizedPL: position.unrealizedPL,
          unrealizedPLPct: position.unrealizedPLPct,
          dayChange: position.dayChange,
          dayChangePct: position.dayChangePct,
          positionsCount: 1,
        },
        profiles: { [sym]: profile },
        newsBySymbol: news ? { [sym]: news } : undefined,
        now,
      })
      .filter((i) => i.symbol === sym && !i.id.startsWith("concentration"));
  }, [position, profile, news, sym, now]);

  const shownPrice =
    scrub !== null && series[scrub] ? series[scrub].value : quote?.price ?? 0;
  // "Today" (1D), or no chart data yet, is measured from yesterday's close.
  const fromPrevClose = range === "1D" || series.length < 2;
  const basePrice = fromPrevClose ? (quote?.previousClose ?? 0) : series[0].value;
  const priceChange = shownPrice - basePrice;
  const priceChangePct = basePrice ? priceChange / basePrice : 0;
  // Colour by the day (not the scrub position) so the line doesn't flip while hovering.
  const chartUp = fromPrevClose ? (quote ? quote.price >= quote.previousClose : true) : windowChange >= 0;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <Link
        href="/"
        className="text-sm text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
      >
        ← Portfolio
      </Link>

      <div className="mt-3 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="tnum text-2xl font-semibold tracking-tight text-[color:var(--color-text)]">
                {sym}
              </h1>
              <p className="text-sm text-[color:var(--color-muted)]">
                {displayName ?? "—"}
                {profile?.sector ? ` · ${profile.sector}` : ""}
              </p>
              <div className="mt-2 flex items-end gap-3">
                <span className="tnum text-3xl font-semibold text-[color:var(--color-text)]">
                  {quote ? formatCurrency(shownPrice) : "—"}
                </span>
                <span className="pb-1 text-sm">
                  <Delta value={priceChange} pct={priceChangePct} />{" "}
                  <span className="text-[color:var(--color-faint)]">
                    {scrub !== null ? "at cursor" : fromPrevClose ? "Today" : RANGE_CHANGE_LABEL[range]}
                  </span>
                </span>
              </div>
            </div>
            <button
              onClick={() => setDialogOpen(true)}
              className="rounded-lg border border-[color:var(--color-border)] px-4 py-2 text-sm font-semibold text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
            >
              + Add lot
            </button>
          </div>

          <div className="mt-4">
            <PerformanceChart
              points={series}
              positive={chartUp}
              onScrub={setScrub}
              baseline={range === "1D" ? quote?.previousClose : undefined}
              emptyMessage={
                candlesState.error
                  ? "Chart data is catching up (free-tier rate limit) — retrying…"
                  : !candlesState.data && quotesReady
                    ? "Loading chart…"
                    : undefined
              }
            />
          </div>
          <div className="mt-3">
            <TimeframeTabs value={range} onChange={setRange} />
          </div>

          {/* Your position */}
          <div className="mt-6">
            <h2 className="mb-3 text-sm font-semibold text-[color:var(--color-text)]">Your position</h2>
            {ready && position ? (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-4 sm:grid-cols-4">
                <Stat label="Shares" value={formatShares(position.shares)} />
                <Stat label="Avg cost" value={formatCurrency(position.avgCost)} />
                <Stat label="Market value" value={formatCurrency(position.marketValue)} />
                <Stat
                  label="Total P&L"
                  node={
                    <span className="text-sm">
                      <Delta value={position.unrealizedPL} pct={position.unrealizedPLPct} />
                    </span>
                  }
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[color:var(--color-border)] p-4 text-sm text-[color:var(--color-muted)]">
                You don&apos;t hold {sym} yet.{" "}
                <button
                  onClick={() => setDialogOpen(true)}
                  className="font-semibold text-[color:var(--color-brand)] hover:underline"
                >
                  Add it to your portfolio
                </button>
                .
              </div>
            )}
          </div>

          {/* News */}
          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[color:var(--color-text)]">
                Latest on {sym}
              </h2>
              {profile?.nextEarnings && (
                <span className="tnum text-xs text-[color:var(--color-muted)]">
                  Next earnings ~ {formatDate(profile.nextEarnings)}
                </span>
              )}
            </div>
            <NewsList articles={news} loading={newsState.loading} emptyLabel={`No recent headlines for ${sym}.`} />
          </div>
        </div>

        {/* Insights */}
        <div className="lg:sticky lg:top-20 lg:self-start">
          <InsightsPanel
            insights={insights}
            title={`Signals for ${sym}`}
            emptyLabel={
              position
                ? `Nothing notable on ${sym} right now.`
                : `Add ${sym} to your portfolio to get tailored signals.`
            }
          />
        </div>
      </div>

      <AddHoldingDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onAdd={addHolding} />
    </div>
  );
}

function Stat({ label, value, node }: { label: string; value?: string; node?: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-[color:var(--color-faint)]">{label}</p>
      {node ?? <p className="tnum mt-0.5 text-sm font-semibold text-[color:var(--color-text)]">{value}</p>}
    </div>
  );
}
