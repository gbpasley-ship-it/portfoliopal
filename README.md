# Perch

A clean, Robinhood-style portfolio tracker: enter your holdings, see performance
across every timeframe (5-minute to all-time), read the news that moves each
position, and get a plain-English read on what to look at — tailored to what you
actually own.

> **Demo mode.** Prices and news are currently **simulated sample data**, not the
> live market, and every surface says so. A real data provider drops in behind
> one interface (see below) without touching the rest of the app. Nothing here
> is financial advice.

## Quick start

```bash
npm install
npm run dev      # http://localhost:3000
```

Open the app, then **Load a sample portfolio** (or add your own holdings). Your
holdings are stored only in your browser — no account, no linking, nothing sent
to a server.

## Scripts

```bash
npm run dev        # dev server
npm run build      # production build
npm run start      # serve the production build
npm run test       # unit tests (Vitest)
npm run check      # typecheck + lint + test
```

## How it's built

- **Next.js 16 / React 19 / TypeScript / Tailwind v4.**
- **One data seam.** All market data flows through `MarketDataProvider`
  (`src/lib/market/`). Today it's a deterministic mock; swapping in Finnhub or
  Twelve Data means writing one class, with no other changes — deliberate
  insurance against a data vendor disappearing.
- **Tested math core.** Cost basis, P&L, weighting and windowed returns live in
  `src/lib/portfolio/math.ts` as pure, unit-tested functions.
- **Pluggable insights.** The "what to look at" engine sits behind
  `InsightEngine`; a rule-based version ships now, a Claude-backed one can
  replace it later.

See `CLAUDE.md` for conventions and `Claude outputs/portfolio-tracker-research.md`
for the competitive research this design is built to answer.

## Roadmap (next)

1. Wire a live market-data provider behind `MarketDataProvider`.
2. Replace rule-based insights with Claude-generated summaries + suggestions.
3. CSV/broker import for faster holding entry.
