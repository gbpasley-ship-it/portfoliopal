# Perch — project spec

Perch is a portfolio tracker: enter your holdings, see performance across every
timeframe, get the news that moves each position, and a plain-English read on
what to look at. Manual entry, data stays in the browser (optional Google
sign-in syncs it to the user's account), honest about what it shows. Built to avoid the failure modes documented in
`Claude outputs/portfolio-tracker-research.md` — read that before big decisions.

## Commands

```bash
npm run dev         # local dev server (http://localhost:3000)
npm run build       # production build
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm run test        # vitest run (unit tests for lib/**)
npm run check       # typecheck + lint + test  ← run this before calling work done
```

## Stack

- Next.js 16 (App Router, `src/` dir) · React 19 · TypeScript (strict)
- Tailwind v4 (tokens in `src/app/globals.css` `@theme`). Dark is the default;
  light mode ("Mist") overrides the same tokens under `:root[data-theme="light"]`,
  toggled by `ThemeToggle` in the header and saved in `perch.theme.v1`
  (`lib/theme.ts`; applied in `<head>` before paint). Never hard-code colors in
  components — use tokens (accent as TEXT is `--color-brand-text`).
- Vitest for unit tests
- No market-data SDK — everything goes through our own provider interface

## Architecture

```
src/lib/market/         Market data. THE VENDOR SEAM.
  provider.ts           MarketDataProvider interface (get quotes/candles/news/…)
  index.ts              getProvider() factory — the ONLY place a vendor is chosen
  mock/                 MockProvider: deterministic demo prices/candles/news
  finnhub/              FinnhubProvider: LIVE quotes + real news + profile/earnings
  twelvedata/           TwelveDataProvider: LIVE candles (charts)
  composite.ts          CompositeProvider: quotes/news → Finnhub, candles → Twelve Data
  cache.ts              CachedProvider: stale-while-revalidate around the live provider
src/lib/assistant/      AI assistant seam. getAssistant() picks Claude vs Null.
  claude-assistant.ts   Claude-backed ("Ask Perch" + "Explain in plain English")
  prompt.ts             System prompt: plain-English, educational, NOT advice
  extract.ts            Screenshot → holdings: prompt, JSON schema, output validator
src/lib/portfolio/      Pure portfolio math (cost basis, P&L, weights, series)
  math.ts               ← unit-tested; keep it pure (no IO, no globals)
  ledger.ts             TRADE LEDGER (source of truth): trades → open lots (FIFO),
                        realized gains (short/long-term), issues (pure, tested)
  options.ts            OPTIONS: bto/sto/btc/stc/expire/assign/exercise → positions,
                        realized, generated stock trades (assignment folds premium
                        into the share price); intrinsic/mark valuation, payoff (tested)
  backup.ts             Backup v2 (trades) / v1 restore, CSV exports, reminder logic
  earnings.ts           Earnings calendar for holdings (upcoming + recent results)
  import.ts             CSV / screenshot-result → reviewable rows (pure, tested)
  analytics.ts          Diversification score + Sharpe/Sortino/vol/drawdown/beta,
                        risk contribution, correlations (pure, tested)
  since-last.ts         "Since you last checked" comparison + plain-English summary
  storage.ts            localStorage persistence (client only)
src/lib/insights/       InsightEngine interface + RuleBasedInsightEngine
src/lib/sync/           Cloud sync (pure, tested): payload validation + hash (payload.ts),
                        upload/download/conflict decision (decide.ts)
src/lib/auth/           Google sign-in (OIDC + PKCE, google.ts), signed-cookie sessions
                        (session.ts), env + origin checks (env.ts). server-only.
src/lib/db/accounts.ts  Postgres: perch_users + perch_portfolios (one JSON row/user,
                        versioned for optimistic concurrency). server-only.
src/lib/news/match.ts   Which companies a story names (ticker/name) → company-news
                        filter, duplicate merging, "Your holdings in this story" tags
src/app/api/            Route handlers — the only client-reachable data access
src/components/         UI (Robinhood-style dark theme)
src/components/account/ CloudSyncProvider (sync engine), AccountMenu, SyncConflictDialog
src/hooks/              usePortfolio (holdings), useJson (fetch)
```

## Rules (do / don't)

- **Never call a data vendor outside `src/lib/market/**`.** Everything reads
  through `MarketDataProvider`. This is our insurance against a vendor shutting
  down (the IEX Cloud lesson). To add a live source: implement the interface,
  return it from `getProvider()`, done — no caller changes.
- **Keep `src/lib/portfolio/math.ts` pure and tested.** Correct numbers are the
  product's core promise. Add a test with any change here.
- **Insights are considerations, never advice.** Every insight explains the
  observation that triggered it. Show `NOT_ADVICE` wherever insights appear.
- **Be honest about demo data.** While `IS_DEMO_DATA` is true, the "Demo data"
  badge must stay visible on any surface showing prices/news. Don't fabricate
  specific, attributable news events — keep mock headlines generic.
- **Trades are the source of truth.** `usePortfolio` stores `perch.trades.v1`;
  `holdings` (open lots) and `realized` are DERIVED by `computeLedger` — never
  store or edit lots directly. Sells are FIFO; fees go into basis/proceeds;
  overselling is reported as an issue, not silently clamped. Pre-ledger
  `perch.holdings.v1` data migrates to opening buys on first load (old key kept).
- **Options are valued honestly.** No free source has live option prices, so a
  position is valued at intrinsic (stock vs strike) unless the user enters a
  mark (`perch.optionMarks.v1`), and the UI always says which. Options are NOT
  in the headline portfolio value (it's labeled "Stocks & ETFs only"); payoff,
  breakeven and max P&L are at expiration. `computeBook` runs options first and
  feeds assignment/exercise stock trades into the stock ledger in place.
  Never suggest rolls, strikes or sizes — show computed facts only.
- **Holdings live in the browser; accounts are optional.** The app always reads
  the browser copy. Signing in with Google (`GOOGLE_CLIENT_ID`/`_SECRET`,
  `AUTH_SECRET`, `DATABASE_URL` — all four or accounts are off and the Sign in
  button is hidden) ALSO keeps a copy in the user's account: `CloudSyncProvider`
  reconciles on sign-in/focus via `decideSync` and saves every local change
  (debounced PUT with `baseVersion`; 409 → re-check). If both sides changed it
  asks (`SyncConflictDialog`) — never silently overwrite. Only trades + option
  marks sync (`CloudPortfolio`); invalid payloads are rejected whole. Scope is
  `openid email profile` only. Users can sign out (keep or clear this device)
  and delete their account. Still no brokerage/bank linking. Storage writes fire
  `DATA_CHANGED_EVENT` so every view reloads. Keep privacy copy accurate.
- **Analytics are a labeled hypothetical.** Ratios use the past year of daily
  prices for TODAY's holdings ("as if held all year"), a fixed 4% risk-free rate
  (`RISK_FREE_RATE`), SPY as benchmark; annualization uses the measured
  periods/year (`periodsPerYearOf`), not an assumed 252. The method note
  (`METHOD_NOTE`) + `NOT_ADVICE` must stay on any surface showing them.
  Diversification "looks through" broad index funds (`BROAD_MARKET_FUNDS`).
- **"Since you last checked"** compares a browser-only price snapshot
  (`perch.lastVisit.v1`) after a 3h+ gap; holdings added since are listed, not
  counted as gains.
- **Imports are reviewed, never trusted.** CSV is parsed in the browser; every
  imported row lands in an editable review table. Unknown numbers stay blank
  ("needs input") — never guessed — and Import is blocked until they're fixed.
- **Client components** need `"use client"`. `src/lib/market/index.ts` is
  server-only; don't import it into client code or tests (import the mock
  modules directly in tests).
- Route params are async in Next 16: `const { symbol } = await params;`.

## Data source status — HYBRID (works around free-tier limits)

- **Quotes + news + profile/earnings: Finnhub** (`FINNHUB_API_KEY`). Free tier is
  60/min with no tight daily cap, so polling prices is safe; news is REAL/credible.
- **Chart candles: Twelve Data** (`TWELVE_DATA_API_KEY`). Free tier = **8 credits/min,
  800/day, 1 credit per symbol**, so it's used *only* for charts. `TwelveDataProvider`
  downloads a few shared base series (`BASE_SERIES` in `twelvedata/map.ts`: 5M–1H are
  slices of one 1-min series, 1M/1Y of one daily series), reuses each for its TTL, and
  throttles through `CreditLimiter` (waits ≤20s, then returns what it has).
- **Chart candles: Alpaca for 4H–MAX** (`ALPACA_API_KEY_ID` + `ALPACA_API_SECRET_KEY`,
  free "Basic" plan: 200 calls/min, SIP feed 15 min delayed). `AlpacaProvider` fetches
  every symbol in ONE paged request per base series (`ALPACA_SERIES`: 5Min → 4H/1D,
  30Min → 1W, 1Day → 1M/1Y, 1Week → MAX), regular hours only, gaps carried forward
  within a session. `CandleRouter` sends 5M–1H to Twelve Data (live minute bars) and
  falls back to Twelve Data if Alpaca fails. The chart says "Chart delayed 15 min"
  on 4H/1D/1W (`delayMinutes` in `/api/candles`). Without Alpaca keys, Twelve Data
  serves every timeframe as before.
- **Candle timestamps are true UTC instants** from every provider (Twelve Data's
  exchange wall-clock datetimes are converted with `lib/market/tz.ts`). The chart's
  crosshair label (`formatChartTime`) shows them in market time (ET).
- **Never draw a partial portfolio chart.** `portfolioSeries` returns `[]` if any
  priced holding lacks candles; the UI shows "Loading chart data… N of M" and retries.
- **Browser chart cache** (`lib/chart-cache.ts`, `useCandles`, `perch.chartCache.v1`):
  every complete chart load is saved in the browser; next visit a saved set that
  covers EVERY symbol is drawn instantly, labeled "Chart saved in this browser
  N min ago · updating…", until fresh data replaces it. Per-timeframe max ages
  (`CHART_CACHE_MAX_AGE`); "clear all" wipes it. All candle reads go through `useCandles`.
  "Today" (1D) is always measured from yesterday's close, matching the holdings table.
- **Market news is filtered to finance stories** (`isFinanceStory` in `finnhub/map.ts`);
  Finnhub's "general" feed otherwise includes non-market world/politics news.
- `getProvider()` composes these (`CompositeProvider`) and wraps them in
  `CachedProvider` (stale-while-revalidate: on a 429 it serves last-known data,
  never $0). With one key that provider does everything; with neither, mock.
- **Why the earlier attempt failed:** Twelve-Data-only burned its 800/day cap on
  frequent quote polling. Never route frequent/polled data through a tight daily cap.
- A missing quote is UNKNOWN (`NaN` → "—" in the UI), never $0/-100% (see
  `aggregatePositions`). Totals and weights cover PRICED holdings only;
  `summarize().unpriced` lists the rest and the UI says what's left out.
- **Instrument kinds** (`lib/market/instruments.ts`, pure, tested): tickers are
  normalized (`normalizeSymbol`: "BRK-B" → "BRK.B", "SPAXX**" → "SPAXX") on import,
  manual entry and load. **Cash/money market** (SPAXX, VMFXX, "CASH") is $1.00 a share
  (`InstrumentAwareProvider`, no vendor call) and imported from broker CSVs (shares =
  dollars when only a value is given). **Mutual funds** (5 letters ending in X):
  Finnhub's free tier won't quote them, so `CompositeProvider` falls back to Twelve
  Data for the daily NAV (cached 30 min); `CandleRouter` fills daily bars Alpaca lacks
  from Twelve Data; intraday they're drawn flat (`isFlatOnChart` +
  `portfolioSeries(..., flatValue)`) with a note. **Crypto / non-US listings** are never
  sent to a vendor; import skips crypto with a reason, and the holdings table says why
  a holding has no price. Cash is excluded from analytics and insights.
- Live/demo state is runtime via `/api/status`; UI reads `useStatus()` (client)
  and `getProvider()` (server, footer). `newsLive` is true once Finnhub is set.

## AI assistant

- **"Ask Perch" chat pop-up** (global, `AssistantProvider` in the layout) + an
  **"Explain in plain English"** button on every news item. Both call
  `POST /api/assistant`, which runs `getAssistant()` (Claude if
  `ANTHROPIC_API_KEY` is set, else `NullAssistant` → "not turned on" state).
- Model defaults to **`claude-haiku-4-5`** (override with `PERCH_ASSISTANT_MODEL`).
- Same rules as everywhere: **educational, never advice** (the system prompt in
  `prompt.ts` forbids buy/sell/hold calls and price predictions). It receives a
  compact holdings summary for context — the one place portfolio data leaves the
  browser; the widget footer says so.
- **Live market snapshot:** when prices are live, `/api/assistant` adds real-time
  quotes for the index ETFs (SPY, QQQ, DIA, IWM) and the 11 sector ETFs
  (`lib/market/snapshot.ts`, server-built — any client-sent `market` is dropped).
  The prompt then says it HAS live data and must quote it, while causes come only
  from the provided headlines (never invented). No snapshot (demo / feed down) →
  the old "no live data" rule.
- The public endpoint is **rate-limited** (`rate-limit.ts`, best-effort in-memory).
- **Screenshot import** (`POST /api/import/screenshot`) reuses the same seam:
  `extractHoldings()` sends the image(s) to **`claude-opus-5-5`** (override with
  `PERCH_IMPORT_MODEL`) with structured JSON output. Images aren't stored; the
  dialog says so. Shares the rate limiter (key `import:<ip>`).
- To exercise it locally without a `.env.local`, use the `perch-railway-env`
  launch config (`railway run npm run dev`, port 3001).

## Next

1. Add a news/earnings vendor (Finnhub free) behind `MarketDataProvider`; flip
   `newsLive` true so earnings insights + real headlines return in live mode.
2. Swap the rule-based insight engine for a Claude-backed one behind
   `InsightEngine` (reuse the assistant seam).
3. Consider streaming the assistant responses for a snappier feel.
