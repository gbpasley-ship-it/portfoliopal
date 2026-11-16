import { describe, expect, it } from "vitest";
import { decideSync } from "./decide";
import { describePortfolio, isEmptyPortfolio, parseCloudPortfolio, portfolioHash } from "./payload";
import type { Trade } from "../portfolio/types";

const buy: Trade = { id: "a", kind: "stock", symbol: "NVDA", side: "buy", shares: 10, price: 100, date: "2026-01-02" };
const opt: Trade = {
  id: "b",
  kind: "option",
  underlying: "AAPL",
  optionType: "call",
  strike: 200,
  expiry: "2026-12-18",
  action: "bto",
  contracts: 1,
  premium: 5,
  date: "2026-02-03",
};

describe("parseCloudPortfolio", () => {
  it("accepts a valid payload and normalizes tickers", () => {
    const p = parseCloudPortfolio({ trades: [{ ...buy, symbol: "brk-b" }, opt], optionMarks: { k: { price: 1.5, at: 5 } } });
    expect(p?.trades).toHaveLength(2);
    expect(p?.trades[0].kind === "stock" && p.trades[0].symbol).toBe("BRK.B");
    expect(p?.optionMarks.k).toEqual({ price: 1.5, at: 5 });
  });
  it("treats missing marks as none", () => {
    expect(parseCloudPortfolio({ trades: [] })).toEqual({ trades: [], optionMarks: {} });
  });
  it("rejects the whole payload if any trade is malformed (never drops data silently)", () => {
    expect(parseCloudPortfolio({ trades: [buy, { ...buy, shares: "ten" }] })).toBeNull();
  });
  it("rejects bad shapes and bad marks", () => {
    expect(parseCloudPortfolio(null)).toBeNull();
    expect(parseCloudPortfolio([])).toBeNull();
    expect(parseCloudPortfolio({ trades: "x" })).toBeNull();
    expect(parseCloudPortfolio({ trades: [], optionMarks: { k: { price: -1, at: 1 } } })).toBeNull();
    expect(parseCloudPortfolio({ trades: [], optionMarks: [] })).toBeNull();
  });
});

describe("portfolioHash", () => {
  it("is stable and content-sensitive", () => {
    const a = { trades: [buy], optionMarks: { x: { price: 1, at: 1 }, y: { price: 2, at: 2 } } };
    const b = { trades: [buy], optionMarks: { y: { price: 2, at: 2 }, x: { price: 1, at: 1 } } };
    expect(portfolioHash(a)).toBe(portfolioHash(b)); // mark order doesn't matter
    expect(portfolioHash(a)).not.toBe(portfolioHash({ ...a, trades: [{ ...buy, shares: 11 }] }));
  });
});

describe("describePortfolio / isEmptyPortfolio", () => {
  it("summarizes", () => {
    expect(describePortfolio({ trades: [buy, opt], optionMarks: {} })).toBe("2 trades · 2 symbols");
    expect(describePortfolio({ trades: [buy], optionMarks: {} })).toBe("1 trade · 1 symbol");
    expect(isEmptyPortfolio({ trades: [], optionMarks: {} })).toBe(true);
  });
});

describe("decideSync", () => {
  const base = { userId: "u1", localHash: "L", localEmpty: false };
  it("does nothing when both sides are empty", () => {
    expect(decideSync({ ...base, localEmpty: true, cloud: null, memo: null }).kind).toBe("none");
  });
  it("uploads a first portfolio to an empty account", () => {
    expect(decideSync({ ...base, cloud: null, memo: null }).kind).toBe("upload");
  });
  it("downloads to an empty device", () => {
    expect(decideSync({ ...base, localEmpty: true, cloud: { version: 3, hash: "C", empty: false }, memo: null }).kind).toBe("download");
  });
  it("adopts identical content", () => {
    expect(decideSync({ ...base, cloud: { version: 3, hash: "L", empty: false }, memo: null }).kind).toBe("adopt");
  });
  it("downloads when only the account changed since last sync", () => {
    const memo = { userId: "u1", version: 2, hash: "L" };
    expect(decideSync({ ...base, cloud: { version: 3, hash: "C", empty: false }, memo }).kind).toBe("download");
  });
  it("uploads when only this device changed since last sync", () => {
    const memo = { userId: "u1", version: 3, hash: "OLD" };
    expect(decideSync({ ...base, cloud: { version: 3, hash: "C", empty: false }, memo }).kind).toBe("upload");
  });
  it("asks when both changed", () => {
    const memo = { userId: "u1", version: 2, hash: "OLD" };
    expect(decideSync({ ...base, cloud: { version: 3, hash: "C", empty: false }, memo }).kind).toBe("conflict");
  });
  it("asks when a different device portfolio meets an account it never synced with", () => {
    expect(decideSync({ ...base, cloud: { version: 3, hash: "C", empty: false }, memo: null }).kind).toBe("conflict");
  });
  it("ignores another user's memo (shared computer)", () => {
    const memo = { userId: "someone-else", version: 3, hash: "L" };
    expect(decideSync({ ...base, cloud: { version: 3, hash: "C", empty: false }, memo }).kind).toBe("conflict");
  });
  it("follows an account that was emptied elsewhere instead of resurrecting it", () => {
    const memo = { userId: "u1", version: 4, hash: "L" };
    expect(decideSync({ ...base, cloud: { version: 5, hash: "E", empty: true }, memo }).kind).toBe("download");
  });
});
