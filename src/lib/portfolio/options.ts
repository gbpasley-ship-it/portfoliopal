/**
 * Options ledger + valuation. Pure (no IO) and unit-tested, like ledger.ts.
 *
 * Contracts are tracked per (underlying, call/put, strike, expiry), long and
 * short separately, with FIFO lots. One contract = 100 shares; premiums are
 * per share.
 *
 *  - bto/sto open long/short lots; stc/btc close them FIFO → realized P&L
 *    (premium difference × 100 × contracts, net of open and close fees).
 *  - expire closes at $0 (long loses the debit, short keeps the credit).
 *  - assign (short) / exercise (long) close at $0 AND create a stock trade at
 *    the strike with the option premium folded into the price — the standard
 *    way the premium flows into cost basis / sale proceeds:
 *        short put assigned  → buy  100n @ strike − net credit/share
 *        short call assigned → sell 100n @ strike + net credit/share
 *        long call exercised → buy  100n @ strike + net debit/share
 *        long put exercised  → sell 100n @ strike − net debit/share
 *    so the option itself realizes $0 and the stock ledger carries the result.
 *
 * Valuation (no free live option prices): intrinsic value from the live stock
 * price, or a user-entered mark. Always labeled which one is used.
 */
import type { OptionTrade, StockTrade } from "./types";

export const MULTIPLIER = 100;
const EPS = 1e-9;
/** Rounds away float dust and never returns −0 (which formats as "−$0.00"). */
const round = (n: number, p = 8) => Math.round(n * 10 ** p) / 10 ** p + 0;

export interface OptionContractRef {
  underlying: string;
  optionType: "call" | "put";
  strike: number;
  expiry: string;
}

export function contractKey(c: OptionContractRef): string {
  return `${c.underlying.toUpperCase()}|${c.optionType}|${c.strike}|${c.expiry}`;
}

/** "NVDA $150 Call · Nov 21 '26" style label. */
export function contractLabel(c: OptionContractRef): string {
  const d = new Date(`${c.expiry}T12:00:00Z`);
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const yy = String(d.getUTCFullYear()).slice(2);
  return `${c.underlying.toUpperCase()} $${c.strike} ${c.optionType === "call" ? "Call" : "Put"} · ${date} '${yy}`;
}

export interface OptionPosition extends OptionContractRef {
  key: string;
  side: "long" | "short";
  /** positive count of open contracts */
  contracts: number;
  /** average open premium per share, incl. open fees (debit for long, net credit for short) */
  avgPremium: number;
  /** long: total debit paid; short: total net credit received — for the open contracts */
  basis: number;
  openedDate: string;
}

export interface OptionRealized extends OptionContractRef {
  key: string;
  side: "long" | "short";
  contracts: number;
  openDate: string;
  closeDate: string;
  how: "closed" | "expired" | "assigned" | "exercised";
  /** realized P&L on the option itself ($0 when folded into stock) */
  gain: number;
  closeTradeId: string;
}

export interface OptionsResult {
  positions: OptionPosition[];
  realized: OptionRealized[];
  /** stock trades created by assignment/exercise, to feed the stock ledger */
  stockTrades: StockTrade[];
  issues: { tradeId: string; message: string }[];
}

interface Lot {
  id: string;
  date: string;
  contracts: number;
  /** per-share premium net of open fees: long = debit incl. fees, short = credit minus fees */
  netPremium: number;
}

export function computeOptions(trades: OptionTrade[]): OptionsResult {
  const books = new Map<string, { ref: OptionContractRef; long: Lot[]; short: Lot[] }>();
  const realized: OptionRealized[] = [];
  const stockTrades: StockTrade[] = [];
  const issues: OptionsResult["issues"] = [];

  const sorted = trades
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i)
    .map(({ t }) => t);

  for (const t of sorted) {
    const ref: OptionContractRef = {
      underlying: t.underlying.trim().toUpperCase(),
      optionType: t.optionType,
      strike: t.strike,
      expiry: t.expiry,
    };
    if (!(t.contracts > 0) || !(t.strike > 0) || !(t.premium >= 0)) {
      issues.push({ tradeId: t.id, message: "Contracts and strike must be positive, and premium can't be negative." });
      continue;
    }
    const key = contractKey(ref);
    const book = books.get(key) ?? { ref, long: [], short: [] };
    books.set(key, book);
    const fees = t.fees && t.fees > 0 ? t.fees : 0;
    const feePerShare = fees / (t.contracts * MULTIPLIER);

    if (t.action === "bto" || t.action === "sto") {
      const long = t.action === "bto";
      if ((long ? book.short : book.long).length) {
        issues.push({
          tradeId: t.id,
          message: `You already have ${long ? "short" : "long"} contracts open here — use ${long ? "Buy to close" : "Sell to close"} instead.`,
        });
      }
      (long ? book.long : book.short).push({
        id: t.id,
        date: t.date,
        contracts: t.contracts,
        netPremium: long ? t.premium + feePerShare : t.premium - feePerShare,
      });
      continue;
    }

    // Closing actions.
    const side: "long" | "short" =
      t.action === "stc" || t.action === "exercise" ? "long" : t.action === "btc" || t.action === "assign" ? "short" : book.long.length ? "long" : "short";
    const lots = side === "long" ? book.long : book.short;
    const open = lots.reduce((s, l) => s + l.contracts, 0);
    if (open < EPS) {
      const what = t.action === "assign" ? "assign" : t.action === "exercise" ? "exercise" : "close";
      issues.push({ tradeId: t.id, message: `No open ${side} ${contractLabel(ref)} contracts to ${what} on ${t.date}.` });
      continue;
    }
    let remaining = t.contracts;
    if (open + EPS < t.contracts) {
      issues.push({ tradeId: t.id, message: `Closes ${t.contracts} contracts but only ${round(open, 6)} are open on ${t.date}.` });
      remaining = open;
    }
    const closing = remaining;
    const how: OptionRealized["how"] =
      t.action === "expire" ? "expired" : t.action === "assign" ? "assigned" : t.action === "exercise" ? "exercised" : "closed";
    let folded = 0; // sum of netPremium × contracts consumed (for assign/exercise)

    while (remaining > EPS && lots.length) {
      const lot = lots[0];
      const take = Math.min(lot.contracts, remaining);
      const share = closing > 0 ? take / closing : 0;
      let gain = 0;
      if (how === "closed") {
        const closeNet = side === "long" ? t.premium - feePerShare : t.premium + feePerShare;
        gain = (side === "long" ? closeNet - lot.netPremium : lot.netPremium - closeNet) * MULTIPLIER * take;
      } else if (how === "expired") {
        gain = (side === "long" ? -lot.netPremium : lot.netPremium) * MULTIPLIER * take - fees * share;
      } else {
        folded += lot.netPremium * take;
      }
      realized.push({
        ...ref,
        key,
        side,
        contracts: round(take),
        openDate: lot.date,
        closeDate: t.date,
        how,
        gain: round(gain, 6),
        closeTradeId: t.id,
      });
      lot.contracts -= take;
      remaining -= take;
      if (lot.contracts <= EPS) lots.shift();
    }

    if (how === "assigned" || how === "exercised") {
      const shares = closing * MULTIPLIER;
      const premiumPerShare = closing > 0 ? folded / closing : 0;
      const isCall = ref.optionType === "call";
      // short put / long call → you BUY shares; short call / long put → you SELL.
      const buys = (how === "assigned" && !isCall) || (how === "exercised" && isCall);
      // Premium received (short) lowers a buy / raises a sale; premium paid (long) does the opposite.
      const adj = how === "assigned" ? premiumPerShare : -premiumPerShare;
      const price = buys ? ref.strike - adj : ref.strike + adj;
      stockTrades.push({
        id: `${t.id}:stock`,
        kind: "stock",
        symbol: ref.underlying,
        side: buys ? "buy" : "sell",
        shares: round(shares),
        price: round(Math.max(0, price), 6),
        ...(fees ? { fees } : {}),
        date: t.date,
        note: `From ${how === "assigned" ? "assignment" : "exercise"} of ${contractLabel(ref)}`,
      });
    }
  }

  const positions: OptionPosition[] = [];
  for (const [key, b] of books) {
    for (const side of ["long", "short"] as const) {
      const lots = side === "long" ? b.long : b.short;
      const contracts = lots.reduce((s, l) => s + l.contracts, 0);
      if (contracts <= EPS) continue;
      const basisPerShareTotal = lots.reduce((s, l) => s + l.netPremium * l.contracts, 0);
      positions.push({
        ...b.ref,
        key,
        side,
        contracts: round(contracts),
        avgPremium: round(basisPerShareTotal / contracts, 6),
        basis: round(basisPerShareTotal * MULTIPLIER, 6),
        openedDate: lots[0].date,
      });
    }
  }
  positions.sort((a, b) => a.expiry.localeCompare(b.expiry) || a.underlying.localeCompare(b.underlying) || a.strike - b.strike);
  return { positions, realized, stockTrades, issues };
}

// ---------------------------------------------------------------------------
// Valuation
// ---------------------------------------------------------------------------

export function intrinsicPerShare(optionType: "call" | "put", strike: number, underlyingPrice: number): number {
  if (!Number.isFinite(underlyingPrice)) return NaN;
  return optionType === "call" ? Math.max(0, underlyingPrice - strike) : Math.max(0, strike - underlyingPrice);
}

export function moneyness(optionType: "call" | "put", strike: number, underlyingPrice: number): "ITM" | "ATM" | "OTM" | "—" {
  if (!Number.isFinite(underlyingPrice)) return "—";
  if (Math.abs(underlyingPrice - strike) / strike < 0.005) return "ATM";
  const itm = optionType === "call" ? underlyingPrice > strike : underlyingPrice < strike;
  return itm ? "ITM" : "OTM";
}

/** Underlying price at which the position breaks even at expiry. */
export function breakeven(p: Pick<OptionPosition, "optionType" | "strike" | "avgPremium">): number {
  return p.optionType === "call" ? p.strike + p.avgPremium : p.strike - p.avgPremium;
}

/** P&L of the whole position at expiry if the underlying finishes at `s`. */
export function payoffAtExpiry(p: OptionPosition, s: number): number {
  const intrinsic = intrinsicPerShare(p.optionType, p.strike, s) * MULTIPLIER * p.contracts;
  return round(p.side === "long" ? intrinsic - p.basis : p.basis - intrinsic, 6);
}

/** Max profit / max loss at expiry for a single leg (Infinity = unlimited). */
export function maxProfitLoss(p: OptionPosition): { maxProfit: number; maxLoss: number } {
  const notional = p.strike * MULTIPLIER * p.contracts;
  if (p.side === "long") {
    return { maxLoss: p.basis, maxProfit: p.optionType === "call" ? Infinity : round(notional - p.basis, 6) };
  }
  return { maxProfit: p.basis, maxLoss: p.optionType === "call" ? Infinity : round(notional - p.basis, 6) };
}

export interface OptionValuation {
  /** per share used for value: the user's mark if set, else intrinsic */
  pricePerShare: number;
  source: "mark" | "intrinsic" | "unknown";
  /** signed: + for long (an asset), − for short (a liability) */
  marketValue: number;
  /** vs basis; NaN when unknown */
  unrealized: number;
}

export function valuePosition(p: OptionPosition, underlyingPrice: number, mark?: number): OptionValuation {
  const hasMark = mark !== undefined && Number.isFinite(mark) && mark >= 0;
  const intrinsic = intrinsicPerShare(p.optionType, p.strike, underlyingPrice);
  const pricePerShare = hasMark ? mark! : intrinsic;
  if (!Number.isFinite(pricePerShare)) return { pricePerShare: NaN, source: "unknown", marketValue: NaN, unrealized: NaN };
  const gross = pricePerShare * MULTIPLIER * p.contracts;
  return {
    pricePerShare,
    source: hasMark ? "mark" : "intrinsic",
    marketValue: round(p.side === "long" ? gross : -gross, 6),
    unrealized: round(p.side === "long" ? gross - p.basis : p.basis - gross, 6),
  };
}

export interface OptionIncomeSummary {
  /** net credit received from sell-to-open trades */
  premiumCollected: number;
  /** realized option P&L from closes and expiries (assign/exercise fold into stock) */
  realized: number;
}

export function summarizeOptionIncome(trades: OptionTrade[], realized: OptionRealized[], year?: number): OptionIncomeSummary {
  const inYear = (d: string) => year === undefined || d.startsWith(`${year}-`);
  const premiumCollected = trades
    .filter((t) => t.action === "sto" && inYear(t.date))
    .reduce((s, t) => s + t.premium * MULTIPLIER * t.contracts - (t.fees ?? 0), 0);
  return {
    premiumCollected: round(premiumCollected, 6),
    realized: round(realized.filter((r) => inYear(r.closeDate)).reduce((s, r) => s + r.gain, 0), 6),
  };
}
