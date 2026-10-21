import { hashStr, mulberry32 } from "./random";
import { getBasePrice } from "./universe";
import { RANGES } from "../ranges";
import type { Candle, RangeKey } from "../types";

/**
 * Deterministic synthetic price path.
 *
 * priceAt(symbol, ts, now) is a pure function: same inputs -> same output. This
 * guarantees internal consistency — a quote at `now` equals the close of the
 * last candle in any series that ends at `now`, so P&L math never contradicts
 * the chart. The path combines a slow exponential drift, a few sinusoids
 * (long / medium / intraday swings) and per-minute deterministic jitter.
 */
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

interface PriceParams {
  mu: number; // annual drift
  waves: { amp: number; periodMs: number; phase: number }[];
  noise: number;
}

function paramsFor(symbol: string): PriceParams {
  const r = mulberry32(hashStr(symbol + "|price"));
  const mu = -0.12 + r() * 0.5; // annual drift in [-12%, +38%]
  const day = 24 * 60 * 60 * 1000;
  const waves = [
    { amp: 0.1 + r() * 0.12, periodMs: (80 + r() * 160) * day, phase: r() * Math.PI * 2 },
    { amp: 0.04 + r() * 0.06, periodMs: (12 + r() * 30) * day, phase: r() * Math.PI * 2 },
    { amp: 0.015 + r() * 0.02, periodMs: (0.5 + r() * 1.5) * day, phase: r() * Math.PI * 2 },
  ];
  const noise = 0.003 + r() * 0.004; // 0.3%–0.7% per-minute jitter
  return { mu, waves, noise };
}

function waveSum(p: PriceParams, ts: number): number {
  let sum = 0;
  for (const w of p.waves) {
    sum += w.amp * Math.sin((ts / w.periodMs) * 2 * Math.PI + w.phase);
  }
  return sum;
}

function minuteNoise(symbol: string, ts: number, amp: number): number {
  const minute = Math.floor(ts / 60000);
  const r = mulberry32((hashStr(symbol) ^ (minute >>> 0)) >>> 0);
  return (r() * 2 - 1) * amp;
}

export function priceAt(symbol: string, ts: number, now: number): number {
  const base = getBasePrice(symbol);
  const p = paramsFor(symbol);
  const years = (ts - now) / YEAR_MS;
  const drift = Math.exp(p.mu * years);
  // Re-center waves so the value at `now` is ~base (recognizable current price).
  const wave = waveSum(p, ts) - waveSum(p, now);
  const noise = minuteNoise(symbol, ts, p.noise);
  const price = base * drift * (1 + wave) * (1 + noise);
  return Math.max(0.01, Math.round(price * 100) / 100);
}

export interface QuoteParts {
  price: number;
  previousClose: number;
}

export function quoteParts(symbol: string, now = Date.now()): QuoteParts {
  const price = priceAt(symbol, now, now);
  // "Previous close" ~= 1 trading day ago for the mock.
  const previousClose = priceAt(symbol, now - 24 * 60 * 60 * 1000, now);
  return { price, previousClose };
}

export function buildCandles(symbol: string, range: RangeKey, now = Date.now()): Candle[] {
  const cfg = RANGES[range];
  const step = cfg.spanMs / cfg.points;
  const start = now - cfg.spanMs;
  const out: Candle[] = [];
  for (let i = 0; i < cfg.points; i++) {
    const openT = start + step * i;
    const closeT = openT + step;
    const s0 = priceAt(symbol, openT, now);
    const sMid = priceAt(symbol, openT + step * 0.5, now);
    const s1 = priceAt(symbol, closeT, now);
    const o = s0;
    const c = s1;
    const h = Math.max(s0, sMid, s1);
    const l = Math.min(s0, sMid, s1);
    const vr = mulberry32((hashStr(symbol + "|vol") ^ Math.floor(closeT / step)) >>> 0)();
    const v = Math.round((0.5 + vr) * 500_000);
    out.push({ t: closeT, o, h, l, c, v });
  }
  // Pin the final close to the live "now" price for chart/quote consistency.
  if (out.length > 0) {
    const last = out[out.length - 1];
    last.c = priceAt(symbol, now, now);
    last.t = now;
    last.h = Math.max(last.h, last.c);
    last.l = Math.min(last.l, last.c);
  }
  return out;
}

/** Deterministic next-earnings timestamp within ~the next 90 days. */
export function nextEarnings(symbol: string, now = Date.now()): number {
  const r = mulberry32(hashStr(symbol + "|earnings"));
  const daysOut = Math.floor(r() * 88) + 1; // 1–88 days out
  const d = new Date(now + daysOut * 24 * 60 * 60 * 1000);
  // Companies report on trading days: roll a Sat/Sun date forward to Monday.
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  d.setHours(16, 30, 0, 0); // after the close
  return d.getTime();
}
