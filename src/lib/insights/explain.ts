import { formatCurrency, formatPercent, formatShares, formatSignedCurrency, formatSignedPercent } from "../format";
import type { PortfolioSummary, Position } from "../portfolio/types";
import type { Insight } from "./types";

/**
 * The longer read behind a "Worth a look" card: the facts that triggered it,
 * what the observation means, and questions to think about. Educational and
 * factual — no buy/sell/hold, no predictions (same rule as the insights
 * themselves). Pure, tested.
 */
export interface InsightExplanation {
  /** the numbers behind the observation, as label/value pairs */
  facts: { label: string; value: string }[];
  /** what this kind of observation means, in plain English */
  meaning: string;
  /** questions worth asking yourself — never instructions */
  consider: string[];
  /** what to send the assistant when the user asks for more */
  askPrompt: string;
}

type Kind = "portfolio-day-move" | "concentration" | "earnings" | "move" | "gain" | "loss" | "sentiment" | "other";

function kindOf(id: string): Kind {
  if (id === "portfolio-day-move") return id;
  const prefix = id.split("-")[0];
  return (["concentration", "earnings", "move", "gain", "loss", "sentiment"] as const).find((k) => k === prefix) ?? "other";
}

/** `n`% of the position in dollars, e.g. what a 10% move would be. */
const slice = (p: Position, pct: number) => formatCurrency(Math.abs(p.marketValue * pct));

function positionFacts(p: Position): InsightExplanation["facts"] {
  const out: InsightExplanation["facts"] = [];
  if (Number.isFinite(p.marketValue)) out.push({ label: "Your position", value: `${formatShares(p.shares)} shares · ${formatCurrency(p.marketValue)}` });
  if (Number.isFinite(p.weight)) out.push({ label: "Share of your portfolio", value: formatPercent(p.weight, 1) });
  if (Number.isFinite(p.price)) out.push({ label: "Price vs your average cost", value: `${formatCurrency(p.price)} vs ${formatCurrency(p.avgCost)}` });
  if (Number.isFinite(p.unrealizedPL)) {
    out.push({ label: "Unrealized gain/loss", value: `${formatSignedCurrency(p.unrealizedPL)} (${formatSignedPercent(p.unrealizedPLPct)})` });
  }
  if (Number.isFinite(p.dayChange)) out.push({ label: "Today", value: `${formatSignedCurrency(p.dayChange)} (${formatSignedPercent(p.dayChangePct)})` });
  return out;
}

export function explainInsight(insight: Insight, position?: Position | null, summary?: PortfolioSummary | null): InsightExplanation {
  const p = position ?? null;
  const sym = insight.symbol ?? "";
  const facts = p ? positionFacts(p) : [];
  const ask = (focus: string) =>
    `Explain this observation from my Perch dashboard in plain English: "${insight.title}" — ${insight.detail} ${focus} Help me understand it; don't tell me whether to buy, sell or hold.`;

  switch (kindOf(insight.id)) {
    case "concentration":
      return {
        facts,
        meaning:
          `When one holding is a big share of your money, its swings become your portfolio's swings. ` +
          (p && Number.isFinite(p.weight)
            ? `At ${formatPercent(p.weight, 0)}, a 10% move in ${sym} moves your whole portfolio about ${formatPercent(p.weight * 0.1, 1)} (${slice(p, 0.1)}) — in either direction.`
            : `A 10% move in it moves your whole portfolio by a large fraction of that.`),
        consider: [
          `Is this size deliberate — a conviction position — or did it grow there as the price rose?`,
          p ? `What would a 20% or 30% drop mean for you in dollars? (About ${slice(p, 0.2)} or ${slice(p, 0.3)}.)` : `What would a 20–30% drop mean for you in dollars?`,
          `Do your other holdings tend to move with it? The Analysis tab shows which ones move together.`,
        ],
        askPrompt: ask(`How does having this much of my portfolio in ${sym} affect my risk?`),
      };

    case "earnings":
      return {
        facts,
        meaning:
          `Each quarter companies report results and update their outlook. The stock often moves more than usual that day — up or down — as the market reacts to the numbers and, often more, to guidance. ` +
          (p ? `For your position, a 5% move would be about ${slice(p, 0.05)}; a 10% move about ${slice(p, 0.1)}.` : ""),
        consider: [
          `Do you know what the market is expecting? The Earnings calendar card shows the consensus EPS estimate.`,
          `Are you comfortable holding through a bigger-than-usual move in either direction?`,
          `Options prices usually rise before earnings because they price in an expected move — useful context if you trade options on it.`,
        ],
        askPrompt: ask(`What usually happens around an earnings report, and what do analysts' estimates mean?`),
      };

    case "move":
      return {
        facts,
        meaning: `A move of this size in one day usually has a cause: company news, an analyst call, sector news, or the whole market moving. Knowing which helps you tell a one-off from a change in the story.`,
        consider: [
          `Is it ${sym}-specific or is the whole market/sector moving? Compare with the S&P 500 on the News tab.`,
          `What do today's ${sym} headlines say? Each story has an "Explain in plain English" button.`,
          `Does the news change why you own it, or just the price?`,
        ],
        askPrompt: ask(`What are common reasons a stock moves this much in a day, and how can I find out which applies?`),
      };

    case "gain":
      return {
        facts,
        meaning: `This gain is "unrealized" — it isn't locked in until you sell, and it can shrink if the price falls. In the US, selling a winner usually means paying tax on the gain; holdings kept more than a year are generally taxed at lower long-term rates.`,
        consider: [
          `Has the position grown into a bigger share of your portfolio than you intended?`,
          `Do you have a plan for winners — a target, a trailing level, or simply holding long-term?`,
          `If you'd sell, how long have you held it? (The Trades list shows your purchase dates.)`,
        ],
        askPrompt: ask(`What does an unrealized gain mean, and how do short- vs long-term capital gains work in general?`),
      };

    case "loss":
      return {
        facts,
        meaning: `The price is well below what you paid. The loss is "unrealized" until you sell. A falling price on its own doesn't say whether the company changed — it's worth separating what happened to the business from what happened to the stock.`,
        consider: [
          `What was your original reason for buying ${sym}? Is it still true?`,
          `If you didn't own it today, would you buy it at this price? (A common way to check for anchoring on your cost.)`,
          `Some investors sell losers to offset taxable gains ("tax-loss harvesting") — a tax professional can say if that applies to you.`,
        ],
        askPrompt: ask(`What should I think about when a stock I own is well below what I paid? Explain concepts like anchoring and tax-loss harvesting.`),
      };

    case "sentiment":
      return {
        facts,
        meaning: `Perch scored the tone of recent ${sym} headlines. Tone is a rough signal: headlines can lean one way while the underlying facts are mixed, and a lot of coverage is already reflected in the price.`,
        consider: [
          `What actually happened — results, a product, a lawsuit, an analyst note?`,
          `Is the coverage about ${sym} itself or just mentions it in passing?`,
          `Use "Explain in plain English" on a story to get past the headline.`,
        ],
        askPrompt: ask(`How should I read news sentiment about a stock I own?`),
      };

    case "portfolio-day-move":
      return {
        facts:
          summary && Number.isFinite(summary.marketValue)
            ? [
                { label: "Portfolio value", value: formatCurrency(summary.marketValue) },
                { label: "Today", value: `${formatSignedCurrency(summary.dayChange)} (${formatSignedPercent(summary.dayChangePct)})` },
              ]
            : [],
        meaning: `A move of this size across your whole portfolio is bigger than a typical day. It's usually driven by one or two large positions, or by the market as a whole.`,
        consider: [
          `Which holdings drove it? The sentence at the top of the page names the biggest movers in dollars.`,
          `Did the whole market move too, or mainly your holdings?`,
          `Is your portfolio more volatile than you'd like? The Analysis tab shows its volatility and beta.`,
        ],
        askPrompt: ask(`What usually drives a big one-day move across a whole portfolio?`),
      };

    default:
      return { facts, meaning: insight.detail, consider: [], askPrompt: ask("") };
  }
}
