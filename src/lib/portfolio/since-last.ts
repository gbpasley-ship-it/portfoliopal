/**
 * "Since you last checked": compares a snapshot saved on the user's last visit
 * with current prices. Pure and tested. Snapshots live in the browser only
 * (see storage.ts) — like holdings, nothing is sent to a server.
 *
 * The change is measured on the shares you hold NOW, priced then vs now, for
 * holdings present at both times. Holdings added or removed in between are
 * listed separately rather than counted as gains/losses.
 */
export interface VisitSnapshot {
  /** ms epoch of the visit */
  t: number;
  /** price per symbol at that visit */
  prices: Record<string, number>;
}

export interface Mover {
  symbol: string;
  priceThen: number;
  priceNow: number;
  /** fractional price change */
  changePct: number;
  /** $ change on the shares held now */
  change: number;
}

export interface SinceLastSummary {
  since: number;
  valueThen: number;
  valueNow: number;
  change: number;
  changePct: number;
  /** sorted by absolute $ impact, biggest first */
  movers: Mover[];
  /** held now but not at the last visit */
  added: string[];
}

/** Don't greet someone who was here a moment ago. */
export const MIN_GAP_MS = 3 * 60 * 60 * 1000;

export function shouldShowSummary(prev: VisitSnapshot | null, now: number): boolean {
  return prev !== null && now - prev.t >= MIN_GAP_MS;
}

export function snapshotFrom(prices: Record<string, number>, now: number): VisitSnapshot {
  const clean: Record<string, number> = {};
  for (const [s, p] of Object.entries(prices)) if (Number.isFinite(p) && p > 0) clean[s.toUpperCase()] = p;
  return { t: now, prices: clean };
}

export function compareToSnapshot(
  prev: VisitSnapshot,
  shares: Record<string, number>,
  pricesNow: Record<string, number>,
): SinceLastSummary {
  const movers: Mover[] = [];
  const added: string[] = [];
  let valueThen = 0;
  let valueNow = 0;
  for (const [raw, qty] of Object.entries(shares)) {
    const sym = raw.toUpperCase();
    const now = pricesNow[sym];
    if (!(qty > 0) || !Number.isFinite(now)) continue;
    const then = prev.prices[sym];
    if (!Number.isFinite(then)) {
      added.push(sym);
      continue;
    }
    valueThen += qty * then;
    valueNow += qty * now;
    movers.push({ symbol: sym, priceThen: then, priceNow: now, changePct: now / then - 1, change: qty * (now - then) });
  }
  movers.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const change = valueNow - valueThen;
  return {
    since: prev.t,
    valueThen,
    valueNow,
    change,
    changePct: valueThen > 0 ? change / valueThen : 0,
    movers,
    added: added.sort(),
  };
}

const usd = (n: number) =>
  `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${(Math.abs(n) * 100).toFixed(1)}%`;

/** Plain-English headline + detail for the pop-up. Describes, never advises. */
export function describeSummary(s: SinceLastSummary): { headline: string; detail: string } {
  const flat = Math.abs(s.changePct) < 0.001;
  const headline = flat
    ? "Your portfolio is about where you left it."
    : `Your portfolio is ${s.change > 0 ? "up" : "down"} ${usd(s.change)} (${s.change > 0 ? "+" : "−"}${pct(s.changePct)}).`;

  const parts: string[] = [];
  const big = s.movers.filter((m) => Math.abs(m.changePct) >= 0.005);
  if (big.length) {
    const top = big[0];
    const sameDirection = Math.sign(top.change) === Math.sign(s.change) && !flat;
    parts.push(
      `${top.symbol} ${sameDirection ? "drove most of that" : "moved the most"}, ${top.change >= 0 ? "up" : "down"} ${pct(top.changePct)} (${top.change >= 0 ? "+" : "−"}${usd(top.change)}).`,
    );
    const others = big.slice(1, 3).map((m) => `${m.symbol} ${m.change >= 0 ? "+" : "−"}${pct(m.changePct)}`);
    if (others.length) parts.push(`Also notable: ${others.join(", ")}.`);
  } else if (s.movers.length) {
    parts.push("None of your holdings moved more than half a percent.");
  }
  if (s.added.length) parts.push(`New since then: ${s.added.join(", ")} (not counted above).`);
  return { headline, detail: parts.join(" ") };
}
