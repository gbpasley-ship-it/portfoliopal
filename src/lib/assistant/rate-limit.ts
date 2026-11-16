/**
 * Best-effort in-memory sliding-window rate limiter. Since the site is public,
 * this caps how fast one client can hit the (paid) assistant endpoint. It resets
 * on redeploy and is per-instance — good enough for an MVP, not a substitute for
 * real auth. Swap for a shared store (e.g. Redis) if this ever needs to be strict.
 */
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_IN_WINDOW = 20;

const hits = new Map<string, number[]>();

export function allowRequest(key: string, now: number = Date.now(), max: number = MAX_IN_WINDOW): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= max) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

/** Test/maintenance helper. */
export function _resetRateLimit(): void {
  hits.clear();
}
