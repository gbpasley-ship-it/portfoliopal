import { instrumentKind } from "../market/instruments";
import { formatPercent, formatSignedPercent } from "../format";
import type { NewsArticle } from "../market/types";
import type { Insight, InsightContext, InsightEngine, InsightLevel } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

const SEVERITY: Record<InsightLevel, number> = { risk: 0, watch: 1, positive: 2, info: 3 };

function sentimentScore(news: NewsArticle[] | undefined): number | null {
  if (!news || news.length === 0) return null;
  const recent = news.slice(0, 6);
  const total = recent.reduce((s, n) => {
    if (n.sentiment === "positive") return s + 1;
    if (n.sentiment === "negative") return s - 1;
    return s;
  }, 0);
  return total / recent.length;
}

function daysUntil(ts: number, now: number): number {
  return Math.round((ts - now) / DAY_MS);
}

/**
 * Transparent, rule-based insight engine. Every insight explains the concrete
 * observation that triggered it. Nothing here is advice — items are phrased as
 * things worth noticing given the user's own holdings.
 */
export class RuleBasedInsightEngine implements InsightEngine {
  readonly id = "rules-v1";

  generate(ctx: InsightContext): Insight[] {
    const { positions, summary, profiles, newsBySymbol, now } = ctx;
    const insights: Insight[] = [];

    if (positions.length === 0) return insights;

    // Portfolio-level day move.
    if (Math.abs(summary.dayChangePct) >= 0.03) {
      const up = summary.dayChangePct > 0;
      insights.push({
        id: "portfolio-day-move",
        level: "info",
        title: `Your portfolio is ${up ? "up" : "down"} ${formatSignedPercent(summary.dayChangePct)} today`,
        detail: `A ${up ? "gain" : "pullback"} of this size across the whole book is larger than a typical day — worth understanding which positions are driving it.`,
        tags: ["portfolio", "volatility"],
      });
    }

    for (const p of positions) {
      // Cash at $1.00 has no price risk, news or earnings — nothing to flag.
      if (instrumentKind(p.symbol) === "cash") continue;
      const profile = profiles[p.symbol] ?? null;
      const news = newsBySymbol?.[p.symbol];
      const sentiment = sentimentScore(news);

      // Concentration.
      if (p.weight >= 0.3) {
        insights.push({
          id: `concentration-${p.symbol}`,
          level: "risk",
          title: `${p.symbol} is ${formatPercent(p.weight, 0)} of your portfolio`,
          detail: `A single position this large means your results are heavily tied to ${p.symbol}. Concentration cuts both ways — consider whether that matches your intent.`,
          symbol: p.symbol,
          tags: ["concentration", "risk"],
        });
      }

      // Earnings proximity, coloured by recent coverage.
      if (profile?.nextEarnings) {
        const d = daysUntil(profile.nextEarnings, now);
        if (d >= 0 && d <= 7) {
          let detail = `${p.symbol} is expected to report earnings ${d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`}. Prints often bring outsized moves.`;
          const level: InsightLevel = "watch";
          if (sentiment !== null && sentiment >= 0.4) {
            detail += " Recent coverage skews positive into the report, which can raise expectations.";
          } else if (sentiment !== null && sentiment <= -0.4) {
            detail += " Recent coverage skews cautious heading in.";
          }
          insights.push({
            id: `earnings-${p.symbol}`,
            level,
            title: `Earnings coming up for ${p.symbol}`,
            detail,
            symbol: p.symbol,
            tags: ["earnings", "catalyst"],
          });
        }
      }

      // Big single-day move on a position that matters.
      if (p.weight >= 0.05 && Math.abs(p.dayChangePct) >= 0.05) {
        const up = p.dayChangePct > 0;
        insights.push({
          id: `move-${p.symbol}`,
          level: "info",
          title: `${p.symbol} moved ${formatSignedPercent(p.dayChangePct)} today`,
          detail: `A ${up ? "jump" : "drop"} this sharp usually has a reason — check the latest ${p.symbol} headlines before reacting.`,
          symbol: p.symbol,
          tags: ["volatility"],
        });
      }

      // Unrealized gain/loss extremes.
      if (p.unrealizedPLPct >= 0.3) {
        insights.push({
          id: `gain-${p.symbol}`,
          level: "positive",
          title: `${p.symbol} is up ${formatSignedPercent(p.unrealizedPLPct)} on your cost`,
          detail: `You're sitting on a sizable gain in ${p.symbol}. Some investors set a plan for trimming winners in advance — worth deciding what yours is.`,
          symbol: p.symbol,
          tags: ["gains"],
        });
      } else if (p.unrealizedPLPct <= -0.2) {
        insights.push({
          id: `loss-${p.symbol}`,
          level: "risk",
          title: `${p.symbol} is down ${formatSignedPercent(p.unrealizedPLPct)} on your cost`,
          detail: `${p.symbol} is well below your entry. Revisit the reason you bought it — is the original thesis still intact?`,
          symbol: p.symbol,
          tags: ["losses", "thesis"],
        });
      }

      // News sentiment skew on a meaningful holding (only when news is provided).
      if (p.weight >= 0.1 && sentiment !== null && Math.abs(sentiment) >= 0.5) {
        const neg = sentiment < 0;
        insights.push({
          id: `sentiment-${p.symbol}`,
          level: neg ? "watch" : "positive",
          title: `Recent ${p.symbol} coverage skews ${neg ? "negative" : "positive"}`,
          detail: `The latest headlines for ${p.symbol}, one of your larger positions, lean ${neg ? "cautious" : "constructive"}. Read past the tone to the underlying facts.`,
          symbol: p.symbol,
          tags: ["news", "sentiment"],
        });
      }
    }

    insights.sort((a, b) => SEVERITY[a.level] - SEVERITY[b.level]);
    return insights;
  }
}

export const insightEngine: InsightEngine = new RuleBasedInsightEngine();
