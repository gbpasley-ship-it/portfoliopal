"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useJson } from "@/hooks/useJson";
import { useCandles } from "@/hooks/useCandles";
import { chartStatusNote } from "@/lib/chart-cache";
import type { ProfilesResponse, QuotesResponse } from "@/lib/api-types";
import type { CompanyProfile } from "@/lib/market/types";
import type { RangeKey } from "@/lib/market/types";
import { RANGE_CHANGE_LABEL } from "@/lib/market/ranges";
import {
  aggregatePositions,
  missingCandleSymbols,
  portfolioSeries,
  sharesBySymbol,
  summarize,
  uniqueSymbols,
  windowReturn,
} from "@/lib/portfolio/math";
import { insightEngine } from "@/lib/insights/engine";
import { formatCurrency } from "@/lib/format";
import { PerformanceChart } from "@/components/PerformanceChart";
import { TimeframeTabs } from "@/components/TimeframeTabs";
import { HoldingsTable } from "./HoldingsTable";
import { AddTradeDialog } from "./AddTradeDialog";
import { TradesDialog } from "./TradesDialog";
import { OptionsCard } from "@/components/options/OptionsCard";
import type { OptionTrade } from "@/lib/portfolio/types";
import { summarizeRealized } from "@/lib/portfolio/ledger";
import { ImportHoldingsDialog } from "./ImportHoldingsDialog";
import { SinceLastVisitDialog } from "./SinceLastVisitDialog";
import { BackupDialog } from "./BackupDialog";
import { EarningsCard } from "./EarningsCard";
import { BACKUP_REMINDER_DAYS, needsBackupReminder } from "@/lib/portfolio/backup";
import { AnalysisSummaryCard } from "@/components/analysis/AnalysisSummaryCard";
import {
  loadBackupMeta,
  loadVisitSnapshot,
  saveVisitSnapshot,
  snoozeBackupReminder,
} from "@/lib/portfolio/storage";
import { compareToSnapshot, shouldShowSummary, snapshotFrom } from "@/lib/portfolio/since-last";
import { EmptyState } from "./EmptyState";
import { InsightsPanel } from "@/components/insights/InsightsPanel";
import { MarketSnapshot } from "@/components/news/MarketSnapshot";
import { Delta } from "@/components/ui/Delta";

/** Twelve Data free tier: 8 credits a minute, one per symbol. */
const CHART_SYMBOLS_PER_MINUTE = 8;

export function PortfolioView() {
  const {
    trades,
    holdings,
    realized,
    issues,
    options,
    ready,
    migrated,
    addTrade,
    addTrades,
    updateTrade,
    removeTrade,
    removeSymbol,
    importHoldings,
    replaceTrades,
    loadSample,
    clearAll,
  } = usePortfolio();
  const [migrationNoticeDismissed, setMigrationNoticeDismissed] = useState(false);
  const [range, setRange] = useState<RangeKey>("1D");
  const [scrub, setScrub] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [tradesOpen, setTradesOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [now] = useState(() => Date.now());
  // Re-read backup bookkeeping whenever holdings change or the dialog closes.
  const [backupTick, setBackupTick] = useState(0);
  const [thisYear] = useState(() => new Date().getFullYear());
  const realizedThisYear = useMemo(() => summarizeRealized(realized, { year: thisYear }).total, [realized, thisYear]);
  const backupMeta = useMemo(() => loadBackupMeta(), [holdings, backupOpen, backupTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const showBackupReminder =
    ready && needsBackupReminder({ holdingsCount: holdings.length, ...backupMeta, now });
  const snoozeBackup = () => {
    snoozeBackupReminder(now + BACKUP_REMINDER_DAYS * 86_400_000);
    setBackupTick((t) => t + 1);
  };

  const symbols = useMemo(() => uniqueSymbols(holdings).sort(), [holdings]);
  // Prices + profiles also cover option underlyings you don't hold as stock.
  const quoteQuery = useMemo(
    () => [...new Set([...symbols, ...options.positions.map((p) => p.underlying)])].sort().join(","),
    [symbols, options.positions],
  );
  const optionTrades = useMemo(() => trades.filter((t): t is OptionTrade => t.kind === "option"), [trades]);

  const quotesState = useJson<QuotesResponse>(
    quoteQuery ? `/api/quote?symbols=${quoteQuery}` : null,
    { refreshMs: 60000 },
  );
  const quotesReady = quotesState.data != null;
  // Fetch candles only AFTER quotes have loaded, so on a cold start quotes get
  // first claim on the rate-limit budget (prices matter more than the chart).
  // A chart saved in this browser shows meanwhile (labeled with its age).
  const candlesState = useCandles(symbols, range, { enabled: quotesReady, refreshMs: 60000 });
  const profilesState = useJson<ProfilesResponse>(
    quoteQuery ? `/api/profile?symbols=${quoteQuery}` : null,
  );

  const quotes = useMemo(() => quotesState.data?.quotes ?? {}, [quotesState.data]);
  // Only use candles for the range on screen — while a new range loads (or if
  // it fails), don't keep drawing the previous range under the new label.
  const candles = useMemo(
    () => (candlesState.data?.range === range ? (candlesState.data?.candles ?? {}) : {}),
    [candlesState.data, range],
  );
  const profiles: Record<string, CompanyProfile | null> = useMemo(
    () => profilesState.data?.profiles ?? {},
    [profilesState.data],
  );

  const names = useMemo(() => {
    const out: Record<string, string> = {};
    // Prefer the name that comes with the quote (no extra request); fall back
    // to the profile endpoint.
    for (const [sym, q] of Object.entries(quotes)) if (q?.name) out[sym] = q.name;
    for (const [sym, prof] of Object.entries(profiles)) if (!out[sym] && prof?.name) out[sym] = prof.name;
    return out;
  }, [quotes, profiles]);

  const positions = useMemo(
    () => aggregatePositions(holdings, quotes, names),
    [holdings, quotes, names],
  );
  const summary = useMemo(() => summarize(positions), [positions]);
  const weights = useMemo(() => {
    const out: Record<string, number> = {};
    if (summary.marketValue > 0) for (const p of positions) if (Number.isFinite(p.marketValue)) out[p.symbol] = p.marketValue / summary.marketValue;
    return out;
  }, [positions, summary.marketValue]);
  // The chart covers holdings with a known price; an unknown ticker (no quote)
  // can't be valued, so it mustn't block the chart forever.
  const chartShares = useMemo(() => {
    const all = sharesBySymbol(holdings);
    return Object.fromEntries(
      Object.entries(all).filter(([sym]) => Number.isFinite(quotes[sym]?.price)),
    );
  }, [holdings, quotes]);
  const series = useMemo(() => portfolioSeries(chartShares, candles), [chartShares, candles]);
  const candlesForRange = candlesState.data?.range === range;
  const chartMissing = useMemo(
    () => (candlesForRange ? missingCandleSymbols(chartShares, candles) : []),
    [chartShares, candles, candlesForRange],
  );
  // Free-tier chart data arrives in batches; while holdings are still missing
  // (or a saved chart is standing in), check back sooner than the 60s poll.
  // Also retry when the request for this range failed outright (e.g. a 429).
  const reloadCandles = candlesState.reload;
  const showingSaved = candlesState.cachedAt !== null;
  const chartNote = chartStatusNote({
    range,
    cachedAt: candlesState.cachedAt,
    delayMinutes: candlesState.data?.delayMinutes,
    now,
  });
  const candlesStalled =
    chartMissing.length > 0 ||
    showingSaved ||
    (!candlesForRange && !candlesState.loading && candlesState.error !== null);
  useEffect(() => {
    if (!candlesStalled) return;
    const id = setTimeout(reloadCandles, 15_000);
    return () => clearTimeout(id);
  }, [candlesStalled, reloadCandles, candlesState.data, candlesState.loading]);
  const windowRet = useMemo(() => windowReturn(series), [series]);
  // The analysis card's year of history waits until this chart has loaded once,
  // so on a cold start the chart gets the free-tier budget first. The timeout is
  // only a backstop for a chart that can't complete (e.g. a holding the chart
  // vendor doesn't cover) — keep it well past a normal cold load.
  const chartReady = candlesForRange && !showingSaved && chartMissing.length === 0 && series.length >= 2;
  const [historyEnabled, setHistoryEnabled] = useState(false);
  if (chartReady && !historyEnabled) setHistoryEnabled(true);
  useEffect(() => {
    const id = setTimeout(() => setHistoryEnabled(true), 4 * 60_000);
    return () => clearTimeout(id);
  }, []);

  const insights = useMemo(
    () =>
      insightEngine.generate({
        positions,
        summary,
        profiles,
        now,
      }),
    [positions, summary, profiles, now],
  );

  // "Since you last checked": compare with the prices saved on the last visit.
  const [prevVisit] = useState(() => loadVisitSnapshot());
  const [sinceDismissed, setSinceDismissed] = useState(false);
  const livePrices = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [sym, q] of Object.entries(quotes)) if (Number.isFinite(q?.price)) out[sym] = q.price;
    return out;
  }, [quotes]);
  const sinceSummary = useMemo(() => {
    if (sinceDismissed || !quotesReady || holdings.length === 0 || !prevVisit) return null;
    if (!shouldShowSummary(prevVisit, now)) return null;
    const s = compareToSnapshot(prevVisit, sharesBySymbol(holdings), livePrices);
    return s.movers.length > 0 ? s : null;
  }, [sinceDismissed, quotesReady, holdings, prevVisit, now, livePrices]);
  // While the pop-up isn't showing, keep "last checked" current as prices refresh.
  useEffect(() => {
    if (sinceSummary || !quotesReady || holdings.length === 0) return;
    saveVisitSnapshot(snapshotFrom(livePrices, Date.now()));
  }, [sinceSummary, quotesReady, holdings.length, livePrices]);
  const dismissSince = useCallback(() => {
    saveVisitSnapshot(snapshotFrom(livePrices, Date.now()));
    setSinceDismissed(true);
  }, [livePrices]);

  if (!ready) {
    return <ViewSkeleton />;
  }

  if (holdings.length === 0 && options.positions.length === 0) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10">
        <EmptyState
          onAdd={() => setDialogOpen(true)}
          onImport={() => setImportOpen(true)}
          onRestore={() => setBackupOpen(true)}
          onLoadSample={loadSample}
        />
        {backupOpen && (
          <BackupDialog trades={trades} holdings={holdings} onRestore={replaceTrades} onClose={() => setBackupOpen(false)} />
        )}
        <AddTradeDialog key={`add-${dialogOpen}`} open={dialogOpen} onClose={() => setDialogOpen(false)} onAdd={addTrade} trades={trades} />
        {/* key flips on each open, so every import starts with fresh state. */}
        <ImportHoldingsDialog
          key={`import-${importOpen}`}
          open={importOpen}
          onClose={() => setImportOpen(false)}
          hasExisting={false}
          onImport={importHoldings}
        />
      </div>
    );
  }

  const hasQuotes = quotesState.data != null;
  // "Today" (1D) is measured from yesterday's close, like the holdings table.
  // Without chart data (no candle source, or still loading) there's no window
  // to measure either, so fall back to today's change rather than a false $0.
  const prevCloseValue = summary.marketValue - summary.dayChange;
  const hasSeries = series.length >= 2;
  const fromPrevClose = range === "1D" || !hasSeries;
  const baseValue = fromPrevClose ? prevCloseValue : series[0].value;
  const shownValue =
    scrub !== null && series[scrub] ? series[scrub].value : summary.marketValue;
  const shownChange = shownValue - baseValue;
  const shownPct = baseValue ? shownChange / baseValue : 0;
  const changeLabel = scrub !== null ? "at cursor" : fromPrevClose ? "Today" : RANGE_CHANGE_LABEL[range];
  const chartUp = range === "1D" ? summary.dayChange >= 0 : windowRet.change >= 0;
  const chartTotal = Object.keys(chartShares).length;
  const chartEmptyMessage =
    chartMissing.length > 0
      ? `Loading chart data… ${chartTotal - chartMissing.length} of ${chartTotal} holdings ready` +
        // Only the per-symbol tier (Twelve Data, live) trickles in 8 a minute.
        (chartMissing.length > CHART_SYMBOLS_PER_MINUTE && !candlesState.data?.delayMinutes
          ? ` · our free data plan sends ${CHART_SYMBOLS_PER_MINUTE} a minute, about ${Math.ceil(chartMissing.length / CHART_SYMBOLS_PER_MINUTE)} min`
          : "")
      : candlesState.error
        ? "Chart data is catching up (free-tier rate limit) — retrying…"
        : !candlesForRange && quotesReady
          ? "Loading chart…"
          : undefined;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Left: value, chart, holdings */}
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm text-[color:var(--color-muted)]">Portfolio value</p>
              <div className="mt-1 flex items-end gap-3">
                <span className="tnum text-4xl font-semibold tracking-tight text-[color:var(--color-text)]">
                  {hasQuotes ? formatCurrency(shownValue) : "—"}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-sm">
                <Delta value={shownChange} pct={shownPct} />
                <span className="text-[color:var(--color-faint)]">
                  {changeLabel}
                </span>
              </div>
              {options.positions.length > 0 && (
                <p className="mt-1 text-[11px] text-[color:var(--color-faint)]">Stocks &amp; ETFs only — options are valued separately below.</p>
              )}
              {!hasQuotes && symbols.length > 0 && (
                <p className="mt-1 text-xs text-[color:var(--color-muted)]">
                  {quotesState.error
                    ? "Live prices are catching up (free-tier rate limit) — retrying…"
                    : "Fetching live prices…"}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => setImportOpen(true)}
                className="rounded-lg border border-[color:var(--color-border)] px-3 py-2 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
              >
                Import
              </button>
              <button
                onClick={() => setDialogOpen(true)}
                className="rounded-lg bg-[color:var(--color-brand)] px-4 py-2 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
              >
                + Add
              </button>
            </div>
          </div>

          <div className="mt-4">
            <PerformanceChart
              points={series}
              positive={chartUp}
              onScrub={setScrub}
              baseline={range === "1D" ? prevCloseValue : undefined}
              emptyMessage={chartEmptyMessage}
            />
          </div>
          <div className="mt-3">
            <TimeframeTabs value={range} onChange={setRange} />
          </div>
          {chartNote && series.length >= 2 && (
            <p className="mt-2 text-[11px] text-[color:var(--color-faint)]">{chartNote}</p>
          )}

          {migrated && !migrationNoticeDismissed && (
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[color:var(--color-brand)]/40 bg-[color:var(--color-up-soft)] px-3 py-2 text-xs text-[color:var(--color-text)]">
              <span className="min-w-0 flex-1">
                Perch now tracks trades. Your {trades.length} holding{trades.length === 1 ? "" : "s"} became opening buy
                trades — your positions are unchanged. Record sells to track realized gains.
              </span>
              <button onClick={() => setTradesOpen(true)} className="font-semibold text-[color:var(--color-brand)] hover:underline">
                View trades
              </button>
              <button onClick={() => setMigrationNoticeDismissed(true)} className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
                Got it
              </button>
            </div>
          )}

          {showBackupReminder && (
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-3 py-2 text-xs text-[color:var(--color-muted)]">
              <span className="min-w-0 flex-1">
                Your holdings live only in this browser.{" "}
                {backupMeta.lastBackupAt ? "They've changed since your last backup." : "Download a backup so clearing browser data can't wipe them."}
              </span>
              <button onClick={() => setBackupOpen(true)} className="font-semibold text-[color:var(--color-brand)] hover:underline">
                Back up now
              </button>
              <button onClick={snoozeBackup} className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
                Not now
              </button>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[color:var(--color-text)]">
              Holdings <span className="text-[color:var(--color-faint)]">({positions.length})</span>
            </h2>
            <div className="flex items-center gap-3">
              <SummaryPills pl={summary.unrealizedPL} plPct={summary.unrealizedPLPct} realized={realizedThisYear} year={thisYear} />
              <button
                onClick={() => setTradesOpen(true)}
                className="rounded-lg border border-[color:var(--color-border)] px-3 py-1.5 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
              >
                Trades
              </button>
            </div>
          </div>
          <div className="mt-3">
            <HoldingsTable
              positions={positions}
              candles={candles}
              onRemoveSymbol={removeSymbol}
            />
          </div>

          <OptionsCard
            options={options}
            optionTrades={optionTrades}
            quotes={quotes}
            profiles={profiles}
            onSave={(ts) => addTrades(ts)}
          />

          <div className="mt-4 flex items-center gap-3 text-xs text-[color:var(--color-faint)]">
            <button onClick={() => setTradesOpen(true)} className="hover:text-[color:var(--color-text)]">
              Trades{issues.length ? ` (${issues.length} to check)` : ""}
            </button>
            <span aria-hidden="true">·</span>
            <button onClick={() => setBackupOpen(true)} className="hover:text-[color:var(--color-text)]">
              Backup &amp; restore
            </button>
            {quotesState.error && <span className="text-[color:var(--color-down)]">Data error: {quotesState.error}</span>}
          </div>
        </div>

        {/* Right: insights + macro news */}
        <div className="space-y-6 lg:sticky lg:top-20 lg:self-start">
          <AnalysisSummaryCard holdings={holdings} historyEnabled={historyEnabled} />
          <EarningsCard symbols={symbols} weights={weights} />
          <InsightsPanel insights={insights} />
          <MarketSnapshot />
        </div>
      </div>

      <AddTradeDialog key={`add-${dialogOpen}`} open={dialogOpen} onClose={() => setDialogOpen(false)} onAdd={addTrade} trades={trades} />
      <ImportHoldingsDialog
        key={`import-${importOpen}`}
        open={importOpen}
        onClose={() => setImportOpen(false)}
        hasExisting={holdings.length > 0}
        onImport={importHoldings}
      />
      {backupOpen && (
        <BackupDialog trades={trades} holdings={holdings} onRestore={replaceTrades} onClose={() => setBackupOpen(false)} />
      )}
      {sinceSummary && (
        <SinceLastVisitDialog summary={sinceSummary} symbols={symbols} profiles={profiles} onClose={dismissSince} />
      )}
      {tradesOpen && (
        <TradesDialog
          trades={trades}
          realized={realized}
          optionRealized={options.realized}
          issues={issues}
          onAdd={() => setDialogOpen(true)}
          onUpdate={updateTrade}
          onRemove={removeTrade}
          onClearAll={clearAll}
          onClose={() => setTradesOpen(false)}
        />
      )}
    </div>
  );
}

function SummaryPills({ pl, plPct, realized, year }: { pl: number; plPct: number; realized: number; year: number }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs">
      <span className="flex items-center gap-2" title="Gain or loss on the shares you still hold">
        <span className="text-[color:var(--color-faint)]">Unrealized</span>
        <Delta value={pl} pct={plPct} className="text-sm" />
      </span>
      {realized !== 0 && (
        <span className="flex items-center gap-2" title={`Gains and losses locked in by sales in ${year} (FIFO)`}>
          <span className="text-[color:var(--color-faint)]">Realized {year}</span>
          <Delta value={realized} className="text-sm" />
        </span>
      )}
    </div>
  );
}

function ViewSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6">
      <div className="h-10 w-48 animate-pulse rounded bg-[color:var(--color-surface)]" />
      <div className="mt-4 h-72 animate-pulse rounded-2xl bg-[color:var(--color-surface)]" />
      <div className="mt-6 h-64 animate-pulse rounded-2xl bg-[color:var(--color-surface)]" />
    </div>
  );
}
