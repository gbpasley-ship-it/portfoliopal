/** Small deterministic PRNG helpers shared by the mock data model. */

/** FNV-1a string hash -> uint32 */
export function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 PRNG. Returns a function producing floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic float in [0,1) from any string key. */
export function hashFloat(key: string): number {
  return mulberry32(hashStr(key))();
}

/** Deterministic pick from an array by string key. */
export function pick<T>(key: string, arr: readonly T[]): T {
  return arr[Math.floor(hashFloat(key) * arr.length) % arr.length];
}
