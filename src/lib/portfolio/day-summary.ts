import type { Position } from "./types";

/**
 * The one-line read at the top of the home screen: how much you're up or
 * down today, and which holdings did it — in dollars, because that's what a
 * 3% move in a 2% position vs a 1% move in a 40% position actually means.
 * Pure and tested; facts only (no "why", no advice).
 */

export interface DayMover {
  symbol: string;
  /** $ contribution today */
  change: number;
  /** true when it's the largest holding by value */
  isLargest: boolean;
}

export interface DaySummary {
  /** total $ change today across priced holdings */
  total: number;
  /** biggest $ gainer today (if any holding is up) */
  topGain: DayMover | null;
  /** biggest $ loser today (if any holding is down) */
  topLoss: DayMover | null;
}

/** Below this many dollars a move isn't worth naming. */
const NOTABLE = 0.5;

export function summarizeDay(positions: Position[]): DaySummary | null {
  const priced = positions.filter((p) => Number.isFinite(p.dayChange) && Number.isFinite(p.marketValue));
  if (priced.length === 0) return null;
  const largest = priced.reduce((a, b) => (b.marketValue > a.marketValue ? b : a));
  const mover = (p: Position): DayMover => ({ symbol: p.symbol, change: p.dayChange, isLargest: p === largest });
  let topGain: Position | null = null;
  let topLoss: Position | null = null;
  for (const p of priced) {
    if (p.dayChange >= NOTABLE && (!topGain || p.dayChange > topGain.dayChange)) topGain = p;
    if (p.dayChange <= -NOTABLE && (!topLoss || p.dayChange < topLoss.dayChange)) topLoss = p;
  }
  return {
    total: priced.reduce((s, p) => s + p.dayChange, 0),
    topGain: topGain && mover(topGain),
    topLoss: topLoss && mover(topLoss),
  };
}

/** "$212.53" — exact for the headline total. */
const exact = (n: number) =>
  `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "$59" — rounded for the movers (the sentence says "about"). */
const approx = (n: number) =>
  `$${Math.abs(n) >= 10 ? Math.round(Math.abs(n)).toLocaleString("en-US") : Math.abs(n).toFixed(2)}`;

export interface SentencePart {
  text: string;
  /** colors a money figure: up / down; undefined = plain text */
  tone?: "up" | "down";
}

/**
 * The headline as parts, so the UI can color the money figures:
 * "You're up $212.53 today. MU added about $59; VFLO — your biggest position — cost you about $67."
 */
export function daySentence(s: DaySummary): SentencePart[] {
  const parts: SentencePart[] = [];
  const t = (text: string, tone?: "up" | "down") => parts.push({ text, tone });
  if (Math.abs(s.total) < 0.005) t("You're flat today.");
  else {
    t(`You're ${s.total > 0 ? "up" : "down"} `);
    t(exact(s.total), s.total > 0 ? "up" : "down");
    t(" today.");
  }
  const name = (m: DayMover) => (m.isLargest ? `${m.symbol} — your biggest position —` : m.symbol);
  const { topGain: g, topLoss: l } = s;
  if (g && l) {
    t(` ${name(g)} added about `);
    t(approx(g.change), "up");
    t(`; ${name(l)} cost you about `);
    t(approx(l.change), "down");
    t(".");
  } else if (g) {
    t(` ${name(g)} added the most, about `);
    t(approx(g.change), "up");
    t(".");
  } else if (l) {
    t(` ${name(l)} cost you the most, about `);
    t(approx(l.change), "down");
    t(".");
  }
  return parts;
}
