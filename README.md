<p align="center"><img src="docs/presentation/perch-logo-mark.svg" width="72" alt="Perch logo"></p>

<h1 align="center">Perch</h1>
<p align="center"><b>See your portfolio clearly.</b><br>ENTR 5000 final project · Grant Pasley</p>

<p align="center">
  <a href="https://perch-production-87ae.up.railway.app">Try the live app</a> ·
  <a href="https://claude.ai/artifact/2CT5PGXaxcSDGVWBENyWUd">Presentation page with demo video</a>
</p>

---

## The opportunity

More people than ever invest on their own, through apps like Robinhood, Fidelity and Schwab. Those apps are good at showing numbers and bad at explaining them. When the market drops, most people can see that they lost money, but not *why*, or how much of their portfolio was riding on one or two stocks.

Portfolio trackers are supposed to fill that gap, and many have failed at it. Before writing any code I researched why. The patterns were consistent:

- **Business models turn against users.** Mint shut down when ad revenue didn't add up.
- **Data vendors disappear.** IEX Cloud closed and took many apps' price feeds with it.
- **Wrong numbers destroy trust.** A broken bank sync or a stock shown at $0 drives one-star reviews faster than anything else.
- **People are wary of handing over their bank login.**
- **The useful parts are paywalled.** Risk and diversification views often cost $10–$20 a month.

Perch is for everyday investors who want to understand what they own, and for active traders like me with a concentrated portfolio (heavy in tech and AI, plus options) who need to see where their risk really sits. The question it answers is simple: *what happened to my money today, and why?*

## The work

Perch is a free web app, live at **[perch-production-87ae.up.railway.app](https://perch-production-87ae.up.railway.app)**. There is no bank login and no fee.

<img src="docs/presentation/1-home-dashboard.jpg" alt="Perch home dashboard with the plain-English daily briefing">

What someone can do with it:

- **Bring in a portfolio in a minute.** Upload a CSV from any brokerage, or a screenshot that AI reads into rows. Every row lands in a review table first, and anything Perch isn't sure about stays blank instead of being guessed.
- **Get one plain sentence a day.** "You're down $463 today. AAPL added about $42; PLTR, your biggest position, cost you about $323."
- **See live prices and charts** on every timeframe from five minutes to all-time.
- **See where the risk sits.** "Your top 2 positions are 61% of your stocks. A 10% drop in NVDA would move you about $1,430."
- **Get "Worth a look" flags** for concentration, big swings and upcoming earnings. Each one opens a fuller explanation, and none of them tell you what to buy or sell.
- **Ask Perch**, a built-in AI assistant that answers questions in plain English using live market data.
- **Read the news about what you own**, tagged by holding, with a one-click plain-English explanation.
- **Go deeper on the Analysis tab:** a diversification score, and risk and return compared to the S&P 500.
- **Track options** (calls and puts, including assignment), see an earnings calendar for your holdings, and export a backup.
- **Sign in with Google (optional)** to have the portfolio follow you across devices.

<img src="docs/presentation/3-insight-explained.jpg" alt="A 'Worth a look' card opened into a plain-English explanation">

<img src="docs/presentation/4-ask-perch-live-market.jpg" alt="Ask Perch answering a question with live market data">

It's built with Next.js and TypeScript, hosted on Railway, with live data from Finnhub, Alpaca and Twelve Data and AI from Anthropic's Claude. The project has more than 40 commits and 302 automated tests on the math that has to be right.

## The learning

**Free data shapes the architecture.** My first version polled prices from a provider with an 800-request daily limit. It ran out within hours, and holdings started showing $0 and −100%. I rebuilt the data layer behind a single interface, so each provider does what its free tier is good at, and any one of them can be swapped out. I also saved charts in the browser so returning visitors don't wait. That interface is also the protection against the IEX Cloud failure I found in my research.

**Honesty is the product.** I made a set of rules and stuck to them. A missing price shows "—", never $0. Demo data is labeled. Imports are reviewed, never guessed. An early version of the AI assistant made up reasons for market moves, so it now gets live quotes and real headlines and is told to quote them rather than invent causes. Nothing in Perch is financial advice.

**Real portfolios break assumptions.** The first time I uploaded my real brokerage file, cash, mutual funds, "BRK-B" and crypto broke the totals, and every weight showed 0%. Testing with sample data never would have caught that.

**Feedback changed the scope.** I started with "no accounts" as a privacy stance. People wanted their portfolio on both phone and laptop, so I added optional Google sign-in with sync, a choice when two devices disagree, account deletion and a plain-English privacy policy. The home screen was redesigned after comparing several layouts side by side.

**Building with an AI coding agent changed my role.** I worked with Claude Code. My job became writing the spec, deciding what mattered, testing with real data and saying when something was wrong. The rules in the project's `CLAUDE.md` file kept every change consistent with the product's promises.

## The next step

1. **Put Perch in front of more investors** and measure whether they come back weekly, which matters more than sign-ups.
2. **Add an investor-level setting** (beginner, intermediate, expert) that changes how much detail Perch shows. Mockups are done.
3. **Build trust signals:** a custom domain and Google's app verification.
4. **Add the most-requested features from my competitor research:** dividend income, alerts and multiple portfolios.
5. **Find a business model that doesn't turn against users.** Any revenue would come from an optional paid tier for advanced analytics, never from selling data or ads.

---

<details>
<summary><b>Running it locally</b></summary>

```bash
npm install
npm run dev        # http://localhost:3000
npm run check      # typecheck + lint + tests
```

Without API keys the app runs on simulated demo data, and says so on every screen. See `.env.local.example` for the optional keys, and `CLAUDE.md` for the architecture and rules.

</details>

*Perch is an informational tool. Nothing in it is investment advice.*
