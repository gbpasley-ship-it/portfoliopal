import type { Quote, RangeKey } from "./types";

/**
 * What kind of thing a ticker is, so Perch can price it honestly. Our sources
 * cover US exchange-listed stocks and ETFs; brokerage exports also contain
 * cash sweeps, mutual funds, crypto and non-US listings. Pure (client + server),
 * tested.
 *
 *  - cash    money market / sweep (SPAXX, VMFXX, "CASH") → $1.00 a share, no vendor call
 *  - fund    US mutual fund (5 letters ending in X: FXAIX) → one price a day (NAV)
 *  - crypto  BTC-USD, ETHUSD… → no source yet; never sent to a vendor
 *  - foreign SHOP.TO, 7203.T… → no source yet; never sent to a vendor
 *  - stock   everything else (stocks, ETFs)
 */
export type InstrumentKind = "stock" | "fund" | "cash" | "crypto" | "foreign";

/** Cash & money-market shares are worth $1.00 (the fund's stable NAV). */
export const CASH_PRICE = 1;

/** Cash placeholders brokers use instead of a fund ticker. */
const CASH_WORDS = new Set(["CASH", "CORE", "FCASH", "MMDA", "QACDS", "SWEEP", "USD"]);

/**
 * Canonical ticker: upper-case, trimmed, broker markers dropped ("SPAXX**"),
 * class shares written with a dot like the exchanges and our data sources do:
 * "BRK-B", "BRK/B", "BRK B" → "BRK.B".
 */
export function normalizeSymbol(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\*+$/, "")
    .trim()
    .replace(/^([A-Z]{1,5})[-/ ]([A-Z])$/, "$1.$2");
}

export function instrumentKind(symbol: string): InstrumentKind {
  const s = normalizeSymbol(symbol);
  if (CASH_WORDS.has(s) || /^[A-Z]{3}XX$/.test(s)) return "cash";
  if (/^[A-Z]{4}X$/.test(s)) return "fund";
  if (/^[A-Z0-9]{2,10}[-/]?(USD|USDT|USDC)$/.test(s)) return "crypto";
  if (/\.[A-Z0-9]{2,3}$/.test(s) || /^\d+\.[A-Z]+$/.test(s)) return "foreign";
  return "stock";
}

/** Can our sources price it at all? (crypto and non-US listings: not yet) */
export function isPriceable(symbol: string): boolean {
  const k = instrumentKind(symbol);
  return k !== "crypto" && k !== "foreign";
}

/** Short, honest label for anything that isn't a plain stock/ETF. */
export const KIND_NOTE: Record<InstrumentKind, string | null> = {
  stock: null,
  fund: "Mutual fund — priced once a day (NAV)",
  cash: "Cash & money market — valued at $1.00 a share",
  crypto: "Crypto — Perch can't price crypto yet",
  foreign: "Non-US listing — Perch can't price this market yet",
};

/** Tickers that are real US ETFs but easy to mistake for the coin itself. */
const LOOKS_LIKE_CRYPTO: Record<string, string> = {
  BTC: "BTC here is the Grayscale Bitcoin Mini Trust ETF. If you hold bitcoin itself, Perch can't price crypto yet.",
  ETH: "ETH here is the Grayscale Ethereum Mini Trust ETF. If you hold ether itself, Perch can't price crypto yet.",
};

export function ambiguityNote(symbol: string): string | undefined {
  return LOOKS_LIKE_CRYPTO[normalizeSymbol(symbol)];
}

const DAILY_RANGES: RangeKey[] = ["1M", "1Y", "MAX"];

/**
 * Holdings drawn as a flat line at today's value on this timeframe instead of
 * from candles: cash always; mutual funds on intraday timeframes (they only
 * price once a day, so no intraday bars exist anywhere).
 */
export function isFlatOnChart(symbol: string, range: RangeKey): boolean {
  const k = instrumentKind(symbol);
  return k === "cash" || (k === "fund" && !DAILY_RANGES.includes(range));
}

/** The $1.00 quote for a cash / money-market holding. */
export function cashQuote(symbol: string, now: number): Quote {
  return {
    symbol: normalizeSymbol(symbol),
    name: "Cash & money market",
    price: CASH_PRICE,
    previousClose: CASH_PRICE,
    dayChange: 0,
    dayChangePct: 0,
    currency: "USD",
    time: now,
  };
}
