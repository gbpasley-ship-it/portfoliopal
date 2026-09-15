# Perch — project spec

Perch is a portfolio tracker: enter your holdings, see performance across every
timeframe, get the news that moves each position, and a plain-English read on
what to look at. Manual entry, data stays in the browser, honest about what it
shows. Built to avoid the failure modes documented in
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
- Tailwind v4 (tokens in `src/app/globals.css` `@theme`)
- Vitest for unit tests
- No market-data SDK — everything goes through our own provider interface

## Architecture

```
src/lib/market/         Market data. THE VENDOR SEAM.
  provider.ts           MarketDataProvider interface (get quotes/candles/news/…)
  index.ts              getProvider() factory — the ONLY place a vendor is chosen
  mock/                 MockProvider: deterministic demo prices/candles/news
  twelvedata/           TwelveDataProvider: LIVE quotes + candles (news still mock)
src/lib/portfolio/      Pure portfolio math (cost basis, P&L, weights, series)
  math.ts               ← unit-tested; keep it pure (no IO, no globals)
  storage.ts            localStorage persistence (client only)
src/lib/insights/       InsightEngine interface + RuleBasedInsightEngine
src/app/api/            Route handlers — the only client-reachable data access
src/components/         UI (Robinhood-style dark theme)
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
- **Holdings stay in the browser.** No server persistence, no account linking in
  v1. If that changes, update onboarding copy about what's stored.
- **Client components** need `"use client"`. `src/lib/market/index.ts` is
  server-only; don't import it into client code or tests (import the mock
  modules directly in tests).
- Route params are async in Next 16: `const { symbol } = await params;`.

## Data source status

- **Live prices/candles: Twelve Data** (`TwelveDataProvider`). Set
  `TWELVE_DATA_API_KEY` in `.env.local` (server-side only) to activate; with no
  key the app runs on the mock provider. Free tier is 8 req/min, so quotes and
  candles are **batched** (`getCandles(symbols[], range)`), names ride along on
  the quote (no separate profile calls on the dashboard).
- **News + earnings: still simulated** (`newsLive === false`). The badge/footer
  say "Live prices · sample news" so nothing is misrepresented.
- Live/demo state is runtime, exposed via `/api/status`; UI reads it through
  `useStatus()` (client) and `getProvider()` (server, in the footer).

## Next

1. Add a news/earnings vendor (Finnhub free: `/company-news`, `/news`,
   `/calendar/earnings`) as another `MarketDataProvider`, composed in
   `getProvider()`. Flip `newsLive` true; earnings insights return in live mode.
2. Swap the rule-based insight engine for a Claude-backed one behind
   `InsightEngine`.
