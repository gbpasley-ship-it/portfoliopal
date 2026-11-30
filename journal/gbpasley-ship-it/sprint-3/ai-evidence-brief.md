# AI evidence brief: Sprint 3

*AI evidence brief, prepared by Claude Code on November 30, 2026, from the Perch git history and project notes. Per the Build Journal guide, keep this separate from your journal. It is source material, not your reflection.*

Course rules this follows (Build Journal guide, jweath.com/entr/5000/assignments/build-journal/):
- Journals are owed for **Sprint 3 and Sprint 4 only** ("No earlier journals are owed").
- The reflection must be **human-written**. AI may point to an unclear sentence, but "it must not write or polish your reflective prose for you."
- Structure: **Hypothesis → Build → Measure → Learn**, plus something you personally verified about the AI/technical work, your answer to the assistant's learning question, what's still muddy, feedback you used or questioned, and your next goal. 300–500 words often suffices.
- Link to **exact versions** (full commit SHAs), not `main`.
- Submit by committing `journal/<your-id>/<sprint>/reflection.md`, then opening one GitHub issue per sprint titled `Learning journal: <your name> — <sprint>`, verifying the links, and closing the issue as your receipt.
- Due dates on the guide: Sprint 3 was **Tue Nov 3**, Sprint 4 was **Thu Nov 19**.

---

## Sprint 3 (Thu Oct 15 to Thu Oct 29)

**Exact version at sprint end:** `8d178c67c6282e13f86a9969cfa347e3fc3450dd`
https://github.com/gbpasley-ship-it/portfoliopal/tree/8d178c67c6282e13f86a9969cfa347e3fc3450dd

**Starting point (before Oct 15):** live prices and real news worked (Finnhub + Twelve Data), CSV/screenshot import existed, AI assistant existed. Perch tracked holdings only (no buy/sell history, no options).

### What was built, by date (20 commits)

| Date | What changed | Commit |
|---|---|---|
| Oct 20 | Portfolio analytics: diversification score, Sharpe/Sortino/beta, Analysis tab; "Since you last checked" pop-up | `1e8db29` |
| Oct 20 | Home "health" box replaced by a compact Analysis summary card | `aa6d327` |
| Oct 21 | Backup, export and restore (holdings lived only in the browser) | `897dbd3` |
| Oct 21 | Earnings calendar for held stocks | `30c6e62` |
| Oct 21 | Trade ledger: buys/sells become the source of truth, FIFO realized gains | `24584d4` |
| Oct 21 | Options support: opening/closing, rolls, assignment, payoff at expiry, intrinsic-value pricing labeled honestly | `a9cb4a0` |
| Oct 27 | Chart loading on the free Twelve Data tier: credit priority, browser chart cache, cancel abandoned requests, error logging | `96c30b2`, `462c788`, `44b4733`, `609580e`, `79050c6` |
| Oct 27 | Alpaca added as chart source for 4H–MAX (15-min delayed) | `0363ef8` |
| Oct 27 | Home redesign: "Cockpit" layout + plain-English daily briefing sentence | `007993d` |
| Oct 28 | "Worth a look" moved below the chart; date/time under the chart crosshair | `ad378a0`, `5821208` |
| Oct 29 | Cash, mutual funds and class shares (BRK-B) priced; crypto/foreign explained instead of shown as $0 | `3bca203` |
| Oct 29 | Dark/light mode toggle; holdings totals row | `0cce133`, `ff96748` |
| Oct 29 | "Worth a look" cards open a fuller explanation with Ask Perch hand-off | `baf823e` |
| Oct 29 | Ask Perch given live index/sector quotes (it had said it had no live data) | `8d178c6` |

### Evidence you have (what you observed)
- Competitor research ("Portfolio tracker feature gaps" report) ranked backup, options lifecycle, a trade ledger and a "what drove my portfolio today" digest as the top gaps. Sprint 3 built the top five.
- **Your own real portfolio broke the app.** After importing your real brokerage CSV, some holdings had no price (cash, mutual funds, BRK-B, crypto), totals became NaN, and every weight showed 0%. Fixed Oct 29.
- **Chart loading was slow / empty** with real holdings on the free data tier; logs showed the limit was credit contention, not Railway. That led to the cache and to adding Alpaca.
- **Ask Perch told users it had no live market data**, even though the app had live data. You caught it from a screenshot. Fixed Oct 29.
- You picked the home design from side-by-side mockups ("A, with B's summary and Worth a look"), then asked for Worth a look below the chart.

### Prompts for your reflection (answer in your own words)
- **Hypothesis:** what did you believe at kickoff on Oct 15 about what users needed most? What was your smallest meaningful test?
- **Measure:** who besides you used it this sprint? Count real conversations or tests. The course aims for 10 per sprint, and synthetic users don't count.
- **Learn:** what did the real-portfolio failure teach you that sample data didn't?
- **AI/technical, personally verified:** what did you check yourself? Examples: totals matched your brokerage, the chart looked right on a real timeframe, Ask Perch's numbers matched a quote site.
- **Muddy:** what's still unclear? For example, whether active traders need options support more than beginners need simplicity.
- **Feedback used or questioned:** what peer or professor feedback did you act on, or push back on?
- **Next goal** going into Sprint 4.
