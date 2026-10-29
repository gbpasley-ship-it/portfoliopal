import { describe, expect, it } from "vitest";
import { parseWallClock, wallClockToUtc } from "./tz";

const NY = "America/New_York";

describe("wallClockToUtc / parseWallClock", () => {
  it("converts New York wall-clock time to UTC in summer and winter", () => {
    expect(new Date(wallClockToUtc(NY, 2026, 10, 27, 9, 30)).toISOString()).toBe("2026-10-27T13:30:00.000Z"); // EDT
    expect(new Date(wallClockToUtc(NY, 2026, 12, 1, 9, 30)).toISOString()).toBe("2026-12-01T14:30:00.000Z"); // EST
  });

  it("handles the DST switch days", () => {
    // 2026-11-01: clocks fall back at 2:00 → 1:00. Noon is EST.
    expect(new Date(wallClockToUtc(NY, 2026, 11, 1, 12, 0)).toISOString()).toBe("2026-11-01T17:00:00.000Z");
    // 2026-03-08: clocks spring forward. 10:00 is EDT.
    expect(new Date(wallClockToUtc(NY, 2026, 3, 8, 10, 0)).toISOString()).toBe("2026-03-08T14:00:00.000Z");
  });

  it("parses Twelve Data style datetimes and dates", () => {
    expect(new Date(parseWallClock("2026-10-27 15:55:00", NY)).toISOString()).toBe("2026-10-27T19:55:00.000Z");
    expect(new Date(parseWallClock("2026-10-27", NY)).toISOString()).toBe("2026-10-27T04:00:00.000Z"); // midnight ET
    expect(parseWallClock("27/10/2026", NY)).toBeNaN();
  });

  it("works for other exchanges' zones", () => {
    expect(new Date(parseWallClock("2026-10-27 08:00", "Europe/London")).toISOString()).toBe("2026-10-27T08:00:00.000Z");
  });
});
