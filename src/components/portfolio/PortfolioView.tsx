"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useJson } from "@/hooks/useJson";
import { useCandles } from "@/hooks/useCandles";
import { chartStatusNote } from "@/lib/chart-cache";
import { instrumentKind, isFlatOnChart, isPriceable } from "@/lib/market/instruments";
import type { EarningsResponse, ProfilesResponse, QuotesResponse } from "@/lib/api-types";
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
import { formatChartTime, formatCurrency } from "@/lib/format";
import { PerformanceChart } from "@/components/PerformanceChart";
import { TimeframeTabs } from "@/components/TimeframeTabs";
import { HoldingsTable, type NextEarnings } from "./HoldingsTable";
import { KpiStrip } from "./KpiStrip";
import { RiskBar } from "./RiskBar";
import { AddTradeDialog } from "./AddTradeDialog";
import { TradesDialog } from "./TradesDialog";
import { OptionsCard } from "@/components/options/OptionsCard";
import type { OptionTrade } from "@/lib/portfolio/types";
import { summarizeRealized } from "@/lib/portfolio/ledger";
import { ImportHoldingsDialog } from "./ImportHoldingsDialog";
import { SinceLastVisitDialog } from "./SinceLastVisitDialog";
import { BackupDialog } from "./BackupDialog";
import { useCloudSync } from "@/components/account/CloudSyncProvider";
import { EarningsCard } from "./EarningsCard";
import { BACKUP_REMINDER_DAYS, needsBackupReminder } from "@/lib/portfolio/backup";
import {
  loadBackupMeta,
  loadVisitSnapshot,
  saveVisitSnapshot,
  snoozeBackupReminder,
} from "@/lib/portfolio/storage";
import { compareToSnapshot, shouldShowSummary, snapshotFrom } from "@/lib/portfolio/since-last";
import { EmptyState } from "./EmptyState";
import { WorthALook } from "@/components/insights/WorthALook";
import { buildEarningsCalendar, marketDate } from "@/lib/portfolio/earnings";
import { daySentence, summarizeDay } from "@/lib/portfolio/day-summary";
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
  const account = useCloudSync();
  // Signed in = the account already keeps a copy; no need to nag about backups.
  const showBackupReminder =
    ready && !account.user && needsBackupReminder({ holdingsCount: holdings.length, ...backupMeta, now });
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
  // Only holdings that have bars on this timeframe: cash (and mutual funds
  // intraday) are drawn flat; crypto / non-US listings have no source yet.
  const candleSymbols = useMemo(
    () => symbols.filter((s) => isPriceable(s) && !isFlatOnChart(s, range)),
    [symbols, range],
  );
  const candlesState = useCandles(candleSymbols, range, { enabled: quotesReady, refreshMs: 60000 });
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
  // can't be valued, so it mustn't block the chart forever. Cash (and mutual
  // funds intraday) add a flat amount instead of needing bars.
  const { chartShares, flatValue, flatFunds } = useMemo(() => {
    const all = sharesBySymbol(holdings);
    const shares: Record<string, number> = {};
    let flat = 0;
    const funds: string[] = [];
    for (const [sym, n] of Object.entries(all)) {
      const price = quotes[sym]?.price;
      if (!Number.isFinite(price)) continue;
      if (isFlatOnChart(sym, range)) {
        flat += n * price;
        if (instrumentKind(sym) === "fund") funds.push(sym);
      } else shares[sym] = n;
    }
    return { chartShares: shares, flatValue: flat, flatFunds: funds };
  }, [holdings, quotes, range]);
  const series = useMemo(() => portfolioSeries(chartShares, candles, flatValue), [chartShares, candles, flatValue]);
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

  // Earnings: one request feeds the calendar card and the table's "Next" column.
  const earningsState = useJson<EarningsResponse>(
    symbols.length ? `/api/earnings?symbols=${symbols.join(",")}` : null,
    { refreshMs: 30 * 60_000 },
  );
  const nextEarnings = useMemo(() => {
    const out: Record<string, NextEarnings> = {};
    const { upcoming } = buildEarningsCalendar(earningsState.data?.events ?? [], { today: marketDate(now) });
    for (const e of upcoming) if (!out[e.symbol]) out[e.symbol] = { date: e.date, daysAway: e.daysAway };
    return out;
  }, [earningsState.data, now]);

  // The headline: "You're up $212.53 today. MU added about $59; …"
  const headline = useMemo(() => {
    const s = quotesReady ? summarizeDay(positions) : null;
    return s ? daySentence(s) : null;
  }, [quotesReady, positions]);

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
  const dateLine = new Date(now).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  });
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
      {/* Headline: what happened today, in a sentence */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0 flex-1">
          <p className="tnum text-xs uppercase tracking-[0.04em] text-[color:var(--color-muted)]">{dateLine}</p>
          <h1 className="mt-1.5 max-w-3xl text-xl font-semibold leading-snug text-[color:var(--color-text)] sm:text-[26px]">
            {headline
              ? headline.map((part, i) =>
                  part.tone ? (
                    <span key={i} className={`tnum ${part.tone === "up" ? "text-[color:var(--color-up)]" : "text-[color:var(--color-down)]"}`}>
                      {part.text}
                    </span>
                  ) : (
                    <span key={i}>{part.text}</span>
                  ),
                )
              : !hasQuotes && symbols.length > 0
                ? quotesState.error
                  ? "Live prices are catching up (free-tier rate limit) — retrying…"
                  : "Fetching live prices…"
                : "Your portfolio"}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={() => setImportOpen(true)}
            className="min-h-10 rounded-lg border border-[color:var(--color-border)] px-3 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
          >
            Import
          </button>
          <button
            onClick={() => setDialogOpen(true)}
            className="min-h-10 rounded-lg bg-[color:var(--color-brand)] px-4 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
          >
            + Trade
          </button>
        </div>
      </div>

      <div className="mt-4">
        <KpiStrip summary={summary} positions={positions} holdings={holdings} hasQuotes={hasQuotes} historyEnabled={historyEnabled} />
        {options.positions.length > 0 && (
          <p className="mt-1.5 text-[11px] text-[color:var(--color-faint)]">Stocks &amp; ETFs only — options are valued separately below.</p>
        )}
        {hasQuotes && summary.unpriced.length > 0 && (
          <p className="mt-1.5 text-[11px] text-[color:var(--color-warn)]">
            Totals leave out {summary.unpriced.join(", ")} — no price available (see the holdings table).
          </p>
        )}
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Left: chart, holdings */}
        <div className="min-w-0">
          <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] px-3.5 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[color:var(--color-text)]">Performance</p>
                <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="tnum font-semibold text-[color:var(--color-text)]">{hasQuotes ? formatCurrency(shownValue) : "—"}</span>
                  <Delta value={shownChange} pct={shownPct} />
                  <span className="text-xs text-[color:var(--color-muted)]">{changeLabel}</span>
                </p>
              </div>
              <TimeframeTabs value={range} onChange={setRange} />
            </div>
            <div className="mt-2">
              <PerformanceChart
              formatTime={(t) => formatChartTime(t, range)}
                points={series}
                positive={chartUp}
                onScrub={setScrub}
                baseline={range === "1D" ? prevCloseValue : undefined}
                emptyMessage={chartEmptyMessage}
              />
            </div>
            {chartNote && series.length >= 2 && (
              <p className="mt-1 text-[11px] text-[color:var(--color-muted)]">{chartNote}</p>
            )}
            {flatFunds.length > 0 && series.length >= 2 && (
              <p className="mt-1 text-[11px] text-[color:var(--color-muted)]">
                Mutual funds ({flatFunds.join(", ")}) price once a day, so on this timeframe they&apos;re shown at their latest price.
              </p>
            )}
          </section>

          <div className="mt-5">
            <WorthALook insights={insights} positions={positions} summary={summary} />
          </div>

          {migrated && !migrationNoticeDismissed && (
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[color:var(--color-brand)]/40 bg-[color:var(--color-up-soft)] px-3 py-2 text-xs text-[color:var(--color-text)]">
              <span className="min-w-0 flex-1">
                Perch now tracks trades. Your {trades.length} holding{trades.length === 1 ? "" : "s"} became opening buy
                trades — your positions are unchanged. Record sells to track realized gains.
              </span>
              <button onClick={() => setTradesOpen(true)} className="font-semibold text-[color:var(--color-brand-text)] hover:underline">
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
                {account.enabled && " Or sign in to keep them in your account."}
              </span>
              <button onClick={() => setBackupOpen(true)} className="font-semibold text-[color:var(--color-brand-text)] hover:underline">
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
            <HoldingsTable positions={positions} nextEarnings={nextEarnings} summary={hasQuotes ? summary : undefined} onRemoveSymbol={removeSymbol} />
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

        {/* Right: risk, what's coming, news */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <RiskBar positions={positions} />
          <EarningsCard weights={weights} data={earningsState.data} loading={earningsState.loading} />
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
