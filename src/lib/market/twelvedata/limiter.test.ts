import { describe, expect, it } from "vitest";
import { CreditLimiter } from "./limiter";

describe("CreditLimiter", () => {
  it("allows up to the per-minute budget immediately", () => {
    const l = new CreditLimiter(8, 60_000);
    expect(l.waitFor(8, 0)).toBe(0);
    l.take(8, 0);
    expect(l.available(0)).toBe(0);
  });

  it("reports how long until enough credits free up", () => {
    const l = new CreditLimiter(8, 60_000);
    l.take(5, 0);
    l.take(3, 10_000);
    expect(l.waitFor(1, 20_000)).toBe(40_000); // oldest stamp (t=0) expires at 60s
    expect(l.waitFor(6, 20_000)).toBe(50_000); // needs the t=10s stamps gone too
    expect(l.waitFor(1, 60_000)).toBe(0);
    expect(l.available(60_000)).toBe(5);
  });

  it("caps a request larger than the window at the window size", () => {
    const l = new CreditLimiter(8, 60_000);
    expect(l.waitFor(20, 0)).toBe(0);
  });

  it("backs off a full window after a vendor 429", () => {
    const l = new CreditLimiter(8, 60_000);
    l.block(1_000);
    expect(l.available(30_000)).toBe(0);
    expect(l.waitFor(1, 30_000)).toBe(31_000);
    expect(l.available(61_000)).toBe(8);
  });
});
