/**
 * Sliding-window credit limiter for Twelve Data's free tier: 8 API credits per
 * minute per key, where every symbol in a batched request costs one credit.
 * Shared by all users of this server instance, so concurrent chart loads queue
 * behind each other instead of tripping a 429. Pure apart from the clock,
 * which callers pass in (tested without timers).
 */
export class CreditLimiter {
  private stamps: number[] = [];
  private blockedUntil = 0;

  constructor(
    readonly perWindow = 8,
    readonly windowMs = 60_000,
  ) {}

  private prune(now: number): void {
    while (this.stamps.length && this.stamps[0] <= now - this.windowMs) this.stamps.shift();
  }

  available(now: number): number {
    this.prune(now);
    if (this.blockedUntil > now) return 0;
    return this.perWindow - this.stamps.length;
  }

  /** ms until `n` credits are free (0 = now). `n` is capped at the window size. */
  waitFor(n: number, now: number): number {
    const need = Math.min(Math.max(n, 1), this.perWindow);
    this.prune(now);
    if (this.blockedUntil > now) return this.blockedUntil - now;
    const short = need - (this.perWindow - this.stamps.length);
    if (short <= 0) return 0;
    return this.stamps[short - 1] + this.windowMs - now;
  }

  take(n: number, now: number): void {
    for (let i = 0; i < n; i++) this.stamps.push(now);
  }

  /** The vendor said 429 anyway (e.g. another process shares the key): back off a full window. */
  block(now: number): void {
    this.blockedUntil = now + this.windowMs;
  }
}
