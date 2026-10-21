import { describe, expect, it } from "vitest";
import {
  breakeven,
  computeOptions,
  contractLabel,
  intrinsicPerShare,
  maxProfitLoss,
  moneyness,
  payoffAtExpiry,
  summarizeOptionIncome,
  valuePosition,
} from "./options";
import { computeBook, sharesHeldOn, summarizeRealized } from "./ledger";
import type { OptionTrade, StockTrade, Trade } from "./types";

let n = 0;
const opt = (
  action: OptionTrade["action"],
  contracts: number,
  premium: number,
  date: string,
  c: Partial<OptionTrade> = {},
): OptionTrade => ({
  id: `o${++n}`,
  kind: "option",
  underlying: "NVDA",
  optionType: "put",
  strike: 150,
  expiry: "2026-11-20",
  action,
  contracts,
  premium,
  date,
  ...c,
});
const stock = (side: "buy" | "sell", shares: number, price: number, date: string, symbol = "NVDA"): StockTrade => ({
  id: `s${++n}`,
  kind: "stock",
  symbol,
  side,
  shares,
  price,
  date,
});

describe("opening and closing", () => {
  it("short put: sell to open, buy to close → realized = credit − debit", () => {
    const r = computeOptions([opt("sto", 2, 3.0, "2026-10-01"), opt("btc", 2, 1.2, "2026-10-15")]);
    expect(r.positions).toEqual([]);
    expect(r.realized.map((x) => [x.side, x.contracts, x.how, x.gain])).toEqual([["short", 2, "closed", (3 - 1.2) * 100 * 2]]);
  });

  it("long call: fees go into the debit and the close", () => {
    const r = computeOptions([
      opt("bto", 1, 5.0, "2026-10-01", { optionType: "call", fees: 1 }),
      opt("stc", 1, 8.0, "2026-10-10", { optionType: "call", fees: 1 }),
    ]);
    expect(r.realized[0].gain).toBeCloseTo(800 - 1 - (500 + 1)); // 298
  });

  it("partial close leaves the rest open at the original average premium (FIFO)", () => {
    const r = computeOptions([opt("sto", 3, 2.0, "2026-10-01"), opt("sto", 1, 4.0, "2026-10-02"), opt("btc", 3, 1.0, "2026-10-05")]);
    expect(r.realized.reduce((s, x) => s + x.gain, 0)).toBeCloseTo((2 - 1) * 300);
    expect(r.positions).toEqual([
      expect.objectContaining({ side: "short", contracts: 1, avgPremium: 4, basis: 400, openedDate: "2026-10-02" }),
    ]);
  });

  it("expired short keeps the credit; expired long loses the debit", () => {
    const short = computeOptions([opt("sto", 1, 2.5, "2026-10-01"), opt("expire", 1, 0, "2026-11-20")]);
    expect(short.realized[0]).toMatchObject({ how: "expired", gain: 250 });
    const long = computeOptions([opt("bto", 2, 1.5, "2026-10-01", { optionType: "call" }), opt("expire", 2, 0, "2026-11-20", { optionType: "call" })]);
    expect(long.realized[0]).toMatchObject({ side: "long", how: "expired", gain: -300 });
  });

  it("flags closing what isn't open and over-closing", () => {
    const none = computeOptions([opt("btc", 1, 1, "2026-10-05")]);
    expect(none.issues[0].message).toMatch(/No open short NVDA \$150 Put/);
    const over = computeOptions([opt("sto", 1, 2, "2026-10-01"), opt("btc", 3, 1, "2026-10-05")]);
    expect(over.issues[0].message).toMatch(/only 1 are open/);
    expect(over.realized[0].contracts).toBe(1);
  });
});

describe("assignment and exercise fold the premium into the stock trade", () => {
  it("short put assigned → buy 100/contract at strike − credit", () => {
    const r = computeOptions([opt("sto", 1, 3.0, "2026-10-01"), opt("assign", 1, 0, "2026-11-20")]);
    expect(r.realized[0]).toMatchObject({ how: "assigned", gain: 0 });
    expect(r.stockTrades).toEqual([
      expect.objectContaining({ symbol: "NVDA", side: "buy", shares: 100, price: 147, date: "2026-11-20" }),
    ]);
  });

  it("short call assigned → sell at strike + credit (covered call)", () => {
    const r = computeOptions([opt("sto", 2, 1.5, "2026-10-01", { optionType: "call", strike: 200 }), opt("assign", 2, 0, "2026-11-20", { optionType: "call", strike: 200 })]);
    expect(r.stockTrades[0]).toMatchObject({ side: "sell", shares: 200, price: 201.5 });
  });

  it("long call exercised → buy at strike + debit; long put exercised → sell at strike − debit", () => {
    const c = computeOptions([opt("bto", 1, 4, "2026-10-01", { optionType: "call" }), opt("exercise", 1, 0, "2026-11-20", { optionType: "call" })]);
    expect(c.stockTrades[0]).toMatchObject({ side: "buy", price: 154 });
    const p = computeOptions([opt("bto", 1, 4, "2026-10-01"), opt("exercise", 1, 0, "2026-11-20")]);
    expect(p.stockTrades[0]).toMatchObject({ side: "sell", price: 146 });
  });

  it("the wheel end-to-end: put assigned, then covered call assigned → one stock gain", () => {
    const trades: Trade[] = [
      opt("sto", 1, 3.0, "2026-09-01"), // $150 put for $3
      opt("assign", 1, 0, "2026-09-19"), // own 100 @ $147
      opt("sto", 1, 2.0, "2026-09-22", { optionType: "call", strike: 160, expiry: "2026-10-17" }),
      opt("assign", 1, 0, "2026-10-17", { optionType: "call", strike: 160, expiry: "2026-10-17" }), // sell 100 @ $162
    ];
    const book = computeBook(trades);
    expect(book.lots).toEqual([]);
    expect(book.issues).toEqual([]);
    // (162 − 147) × 100 = 1,500 = both premiums (300 + 200) + the 10-point strike gain (1,000)
    expect(summarizeRealized(book.realized).total).toBe(1500);
    expect(book.options.positions).toEqual([]);
  });

  it("assigned shares can be sold the same day (generated trade keeps its place)", () => {
    const trades: Trade[] = [opt("sto", 1, 3, "2026-09-01"), opt("assign", 1, 0, "2026-09-19"), stock("sell", 100, 150, "2026-09-19")];
    const book = computeBook(trades);
    expect(book.issues).toEqual([]);
    expect(summarizeRealized(book.realized).total).toBe(300); // sold at the strike: keep the premium
    expect(sharesHeldOn(trades, "NVDA", "2026-09-19")).toBe(0);
  });

  it("a naked call assignment shows up as an oversell in the stock ledger", () => {
    const book = computeBook([opt("sto", 1, 2, "2026-10-01", { optionType: "call" }), opt("assign", 1, 0, "2026-11-20", { optionType: "call" })]);
    expect(book.issues.some((i) => /only 0/.test(i.message))).toBe(true);
  });
});

describe("valuation", () => {
  const shortPut = computeOptions([opt("sto", 2, 3.0, "2026-10-01")]).positions[0];
  const longCall = computeOptions([opt("bto", 1, 5.0, "2026-10-01", { optionType: "call" })]).positions[0];

  it("intrinsic, moneyness and breakeven", () => {
    expect(intrinsicPerShare("call", 150, 160)).toBe(10);
    expect(intrinsicPerShare("put", 150, 160)).toBe(0);
    expect(moneyness("put", 150, 140)).toBe("ITM");
    expect(moneyness("call", 150, 150.5)).toBe("ATM");
    expect(breakeven(shortPut)).toBe(147);
    expect(breakeven(longCall)).toBe(155);
  });

  it("payoff at expiry and max profit/loss", () => {
    expect(payoffAtExpiry(shortPut, 160)).toBe(600); // keep the credit
    expect(payoffAtExpiry(shortPut, 140)).toBe(600 - 2000); // −1,400
    expect(payoffAtExpiry(longCall, 170)).toBe(1500);
    expect(maxProfitLoss(shortPut)).toEqual({ maxProfit: 600, maxLoss: 30000 - 600 });
    expect(maxProfitLoss(longCall)).toEqual({ maxProfit: Infinity, maxLoss: 500 });
  });

  it("values at intrinsic unless the user enters a mark — and says which", () => {
    expect(valuePosition(shortPut, 140)).toEqual({ pricePerShare: 10, source: "intrinsic", marketValue: -2000, unrealized: 600 - 2000 });
    expect(valuePosition(shortPut, 160, 1.25)).toEqual({ pricePerShare: 1.25, source: "mark", marketValue: -250, unrealized: 350 });
    expect(valuePosition(longCall, NaN).source).toBe("unknown");
  });

  it("labels contracts readably", () => {
    expect(contractLabel({ underlying: "nvda", optionType: "put", strike: 150, expiry: "2026-11-20" })).toBe("NVDA $150 Put · Nov 20 '26");
  });
});

describe("summarizeOptionIncome", () => {
  it("totals premium collected and realized option P&L by year", () => {
    const trades = [opt("sto", 1, 3, "2026-01-05"), opt("btc", 1, 1, "2026-02-01"), opt("sto", 2, 1, "2025-12-01", { strike: 140 })];
    const r = computeOptions(trades);
    expect(summarizeOptionIncome(trades, r.realized, 2026)).toEqual({ premiumCollected: 300, realized: 200 });
    expect(summarizeOptionIncome(trades, r.realized).premiumCollected).toBe(500);
  });
});

describe("no negative zero", () => {
  it("a worthless short position is worth exactly 0, not −0", () => {
    const p = computeOptions([opt("sto", 2, 3.0, "2026-10-01")]).positions[0];
    expect(Object.is(valuePosition(p, 200).marketValue, 0)).toBe(true);
  });
});
