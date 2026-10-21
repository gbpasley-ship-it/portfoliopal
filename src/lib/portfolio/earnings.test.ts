import { describe, expect, it } from "vitest";
import type { EarningsEvent } from "../market/types";
import { buildEarningsCalendar, daysBetween, marketDate, relativeDay, surpriseOf, timingLabel } from "./earnings";

const ev = (symbol: string, date: string, extra: Partial<EarningsEvent> = {}): EarningsEvent => ({
  symbol,
  date,
  hour: "amc",
  ...extra,
});

describe("date helpers", () => {
  it("uses the New York calendar date", () => {
    // 01:00 UTC on Oct 22 is still Oct 21 in New York
    expect(marketDate(Date.parse("2026-10-22T01:00:00Z"))).toBe("2026-10-21");
    expect(marketDate(Date.parse("2026-10-22T15:00:00Z"))).toBe("2026-10-22");
  });
  it("counts calendar days across month ends", () => {
    expect(daysBetween("2026-10-21", "2026-11-02")).toBe(12);
    expect(daysBetween("2026-10-21", "2026-10-14")).toBe(-7);
  });
  it("labels timing and relative days", () => {
    expect(timingLabel("bmo")).toBe("Before open");
    expect(timingLabel("")).toBe("Time not announced");
    expect([0, 1, 5].map(relativeDay)).toEqual(["Today", "Tomorrow", "In 5 days"]);
  });
});

describe("surpriseOf", () => {
  it("is relative to the size of the estimate, sign-safe for negative EPS", () => {
    expect(surpriseOf({ epsActual: 1.1, epsEstimate: 1.0 })).toBeCloseTo(0.1);
    expect(surpriseOf({ epsActual: -0.5, epsEstimate: -1.0 })).toBeCloseTo(0.5); // smaller loss = beat
    expect(surpriseOf({ epsActual: 1, epsEstimate: undefined })).toBeUndefined();
    expect(surpriseOf({ epsActual: 1, epsEstimate: 0 })).toBeUndefined();
  });
});

describe("buildEarningsCalendar", () => {
  const today = "2026-10-21";
  const events: EarningsEvent[] = [
    ev("AAPL", "2026-11-02", { epsEstimate: 1.62 }),
    ev("MSFT", "2026-10-28", { hour: "amc" }),
    ev("JNJ", "2026-10-28", { hour: "bmo" }),
    ev("NVDA", "2027-02-25"), // beyond the window
    ev("TSLA", "2026-10-21", { hour: "amc" }), // today, not yet reported
    ev("NFLX", "2026-10-16", { epsEstimate: 5.0, epsActual: 5.6 }), // beat
    ev("INTC", "2026-10-15", { epsEstimate: 0.2, epsActual: 0.18 }), // missed
    ev("KO", "2026-10-14", { epsEstimate: 0.75, epsActual: 0.754 }), // in line
    ev("IBM", "2026-09-01", { epsEstimate: 2, epsActual: 2.1 }), // too old
    ev("ORCL", "2026-10-10"), // past, never got an actual → neither list
  ];

  it("lists upcoming releases in date then time-of-day order", () => {
    const { upcoming } = buildEarningsCalendar(events, { today, weights: { AAPL: 0.3 } });
    expect(upcoming.map((e) => [e.symbol, e.daysAway])).toEqual([
      ["TSLA", 0],
      ["JNJ", 7], // before open sorts ahead of after close
      ["MSFT", 7],
      ["AAPL", 12],
    ]);
    expect(upcoming.find((e) => e.symbol === "AAPL")!.weight).toBe(0.3);
  });

  it("lists recent results with a descriptive outcome", () => {
    const { recent } = buildEarningsCalendar(events, { today });
    expect(recent.map((e) => [e.symbol, e.daysAgo, e.outcome])).toEqual([
      ["NFLX", 5, "beat"],
      ["INTC", 6, "missed"],
      ["KO", 7, "in line"],
    ]);
    expect(recent[0].surprise).toBeCloseTo(0.12);
  });

  it("moves today's release to results once the actual is published", () => {
    const { upcoming, recent } = buildEarningsCalendar([ev("TSLA", today, { epsEstimate: 1, epsActual: 1.2 })], { today });
    expect(upcoming).toEqual([]);
    expect(recent.map((e) => [e.symbol, e.daysAgo, e.outcome])).toEqual([["TSLA", 0, "beat"]]);
  });
});
