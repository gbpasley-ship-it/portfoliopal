import { beforeEach, describe, expect, it } from "vitest";
import { _resetRateLimit, allowRequest } from "./rate-limit";

describe("allowRequest", () => {
  beforeEach(() => _resetRateLimit());

  it("allows up to the limit then blocks within the window", () => {
    const now = 1_000_000;
    for (let i = 0; i < 20; i++) {
      expect(allowRequest("1.2.3.4", now)).toBe(true);
    }
    expect(allowRequest("1.2.3.4", now)).toBe(false);
  });

  it("tracks each client independently", () => {
    const now = 1_000_000;
    for (let i = 0; i < 20; i++) allowRequest("a", now);
    expect(allowRequest("a", now)).toBe(false);
    expect(allowRequest("b", now)).toBe(true);
  });

  it("frees up capacity after the window passes", () => {
    const now = 1_000_000;
    for (let i = 0; i < 20; i++) allowRequest("a", now);
    expect(allowRequest("a", now)).toBe(false);
    // 11 minutes later
    expect(allowRequest("a", now + 11 * 60 * 1000)).toBe(true);
  });
});
