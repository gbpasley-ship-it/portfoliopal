import { describe, expect, it } from "vitest";
import { formatChartTime } from "./format";

// 2026-10-27 10:35 ET (EDT) = 14:35Z; Alpaca daily bars sit at midnight ET (04:00Z).
const intraday = Date.parse("2026-10-27T14:35:00Z");
const daily = Date.parse("2026-10-27T04:00:00Z");

describe("formatChartTime", () => {
  it("shows the time on intraday charts, in market time", () => {
    expect(formatChartTime(intraday, "1D")).toBe("10:35 AM ET");
    expect(formatChartTime(intraday, "5M")).toBe("10:35 AM ET");
  });
  it("adds the day on multi-day intraday charts", () => {
    expect(formatChartTime(intraday, "1W")).toBe("Tue, Oct 27, 10:35 AM ET");
    expect(formatChartTime(intraday, "4H")).toBe("Tue, Oct 27, 10:35 AM ET");
  });
  it("shows dates on daily and weekly charts — the bar's own trading date", () => {
    expect(formatChartTime(daily, "1M")).toBe("Tue, Oct 27");
    expect(formatChartTime(daily, "1Y")).toBe("Oct 27, 2026");
    expect(formatChartTime(Date.parse("2026-10-26T04:00:00Z"), "MAX")).toBe("Week of Oct 26, 2026");
  });
  it("is empty for a missing time", () => {
    expect(formatChartTime(NaN, "1D")).toBe("");
  });
});
