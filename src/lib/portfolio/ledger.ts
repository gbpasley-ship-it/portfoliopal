/**
 * The trade ledger: trades are the source of truth; open lots and realized
 * gains are DERIVED here. Pure (no IO) and unit-tested — the numbers this
 * produces feed cost basis and P&L everywhere, so correctness comes first.
 *
 * Method:
 *  - Trades are applied in date order (same-day trades in entry order).
 *  - Sells consume open lots FIFO (first in, first out — the US default).
 *  - Buy fees are added to the lot's cost; sell fees reduce proceeds,
 *    allocated pro-rata across the lots a sell consumes.
 *  - A sell larger than the shares held closes what's there and reports an
 *    issue for the excess (short selling isn't modelled).
 *  - Long-term = held more than one year (sold after the 1-year anniversary).
 */
import type { Holding, OptionTrade, RealizedLot, StockTrade, Trade } from "./types";
import { computeOptions, type OptionsResult } from "./options";

export interface LedgerIssue {
  tradeId: string;
  message: string;
}

export interface LedgerResult {
  /** open lots — the shape every existing consumer (math, analytics…) reads */
  lots: Holding[];
  realized: RealizedLot[];
  issues: LedgerIssue[];
}

const EPS = 1e-9;

/** Stable date order; ties keep the order trades were entered. */
export function sortTrades<T extends { date: string }>(trades: T[]): T[] {
  return trades
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i)
    .map(({ t }) => t);
}

function isLongTerm(buyDate: string, sellDate: string): boolean {
  const b = new Date(`${buyDate}T00:00:00Z`);
  const anniversary = Date.UTC(b.getUTCFullYear() + 1, b.getUTCMonth(), b.getUTCDate());
  return Date.parse(`${sellDate}T00:00:00Z`) > anniversary;
}

const round = (n: number, p = 10) => Math.round(n * 10 ** p) / 10 ** p;

export function computeLedger(trades: Trade[]): LedgerResult {
  // Open lots per symbol, oldest first. cost = total cost of the REMAINING shares.
  const open = new Map<string, { id: string; date: string; shares: number; cost: number; note?: string }[]>();
  const realized: RealizedLot[] = [];
  const issues: LedgerIssue[] = [];

  for (const t of sortTrades(trades.filter((x): x is StockTrade => x.kind === "stock"))) {
    const sym = t.symbol.trim().toUpperCase();
    const fees = t.fees && t.fees > 0 ? t.fees : 0;
    if (!(t.shares > 0) || !(t.price >= 0)) {
      issues.push({ tradeId: t.id, message: "Shares must be positive and price can't be negative." });
      continue;
    }
    const lots = open.get(sym) ?? [];
    open.set(sym, lots);

    if (t.side === "buy") {
      lots.push({ id: t.id, date: t.date, shares: t.shares, cost: t.shares * t.price + fees, note: t.note });
      continue;
    }

    // Sell: consume FIFO.
    const held = lots.reduce((s, l) => s + l.shares, 0);
    let remaining = t.shares;
    if (held + EPS < t.shares) {
      issues.push({
        tradeId: t.id,
        message: `Sells ${t.shares} ${sym} but only ${round(held, 6)} ${held === 1 ? "is" : "are"} held on ${t.date}.`,
      });
      remaining = held;
    }
    const sold = remaining;
    while (remaining > EPS && lots.length) {
      const lot = lots[0];
      const take = Math.min(lot.shares, remaining);
      const costPart = lot.cost * (take / lot.shares);
      const proceeds = take * t.price - (sold > 0 ? fees * (take / sold) : 0);
      realized.push({
        symbol: sym,
        shares: round(take),
        buyDate: lot.date,
        sellDate: t.date,
        cost: round(costPart),
        proceeds: round(proceeds),
        gain: round(proceeds - costPart),
        longTerm: isLongTerm(lot.date, t.date),
        sellTradeId: t.id,
      });
      lot.shares -= take;
      lot.cost -= costPart;
      remaining -= take;
      if (lot.shares <= EPS) lots.shift();
    }
  }

  const lots: Holding[] = [];
  for (const [symbol, list] of open) {
    for (const l of list) {
      if (l.shares <= EPS) continue;
      lots.push({
        id: l.id,
        symbol,
        shares: round(l.shares),
        entryPrice: round(l.cost / l.shares),
        entryDate: l.date,
        ...(l.note ? { note: l.note } : {}),
      });
    }
  }
  return { lots, realized, issues };
}

/** Existing holdings → opening buy trades (migration + CSV/backup-v1 imports). Lot ids are kept. */
export function holdingsToTrades(holdings: Holding[]): StockTrade[] {
  return holdings.map((h) => ({
    id: h.id,
    kind: "stock" as const,
    symbol: h.symbol.trim().toUpperCase(),
    side: "buy" as const,
    shares: h.shares,
    price: h.entryPrice,
    date: h.entryDate,
    ...(h.note ? { note: h.note } : {}),
  }));
}

export interface RealizedSummary {
  total: number;
  shortTerm: number;
  longTerm: number;
  count: number;
}

/** Totals of realized gains, optionally only for sells in a given calendar year. */
export function summarizeRealized(realized: RealizedLot[], opts: { year?: number; symbol?: string } = {}): RealizedSummary {
  const rows = realized.filter(
    (r) =>
      (opts.year === undefined || r.sellDate.startsWith(`${opts.year}-`)) &&
      (opts.symbol === undefined || r.symbol === opts.symbol.toUpperCase()),
  );
  const sum = (xs: RealizedLot[]) => round(xs.reduce((s, r) => s + r.gain, 0), 6);
  return {
    total: sum(rows),
    shortTerm: sum(rows.filter((r) => !r.longTerm)),
    longTerm: sum(rows.filter((r) => r.longTerm)),
    count: new Set(rows.map((r) => r.sellTradeId)).size,
  };
}

/** Shares held of `symbol` on `date` (inclusive) — for validating a new sell. */
export function sharesHeldOn(trades: Trade[], symbol: string, date: string): number {
  const sym = symbol.trim().toUpperCase();
  const { lots } = computeBook(trades.filter((t) => t.date <= date));
  return round(lots.filter((l) => l.symbol === sym).reduce((s, l) => s + l.shares, 0), 6);
}

export interface BookResult extends LedgerResult {
  options: OptionsResult;
}

/**
 * The whole book: options first (assignment/exercise create stock trades),
 * then the stock ledger over user stock trades + those generated trades.
 * Generated trades take the place of the option trade that created them, so
 * same-day ordering (e.g. assigned shares sold later that day) stays right.
 */
export function computeBook(trades: Trade[]): BookResult {
  const options = computeOptions(trades.filter((t): t is OptionTrade => t.kind === "option"));
  const generated = new Map(options.stockTrades.map((s) => [s.id.replace(/:stock$/, ""), s]));
  const stockSeq: StockTrade[] = [];
  for (const t of trades) {
    if (t.kind === "stock") stockSeq.push(t);
    else if (generated.has(t.id)) stockSeq.push(generated.get(t.id)!);
  }
  const stock = computeLedger(stockSeq);
  return { ...stock, issues: [...stock.issues, ...options.issues], options };
}

/** The ticker a trade is about (stock symbol or option underlying). */
export function tradeSymbol(t: Trade): string {
  return (t.kind === "stock" ? t.symbol : t.underlying).toUpperCase();
}
