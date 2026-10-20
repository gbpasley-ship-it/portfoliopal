/**
 * Portfolio analytics: diversification score + risk/return ratios.
 *
 * Pure (no IO) and unit-tested, like math.ts — these numbers carry the same
 * "correct or don't show it" promise. Method, stated in the UI too:
 *  - Ratios are computed on the past year of DAILY closes for the holdings
 *    you hold TODAY, as if you'd held these exact shares all year (a
 *    hypothetical backtest, not your actual trading history).
 *  - Sharpe/Sortino use a fixed annual risk-free rate (RISK_FREE_RATE).
 *  - Beta/correlation are measured against a benchmark (the S&P 500 via SPY).
 * Everything here is description, never advice.
 */
import type { Candle } from "@/lib/market/types";
import { portfolioSeries } from "./math";

export const TRADING_DAYS = 252;
/** Approximate annual yield on short-term US Treasuries, used for Sharpe/Sortino. */
export const RISK_FREE_RATE = 0.04;
export const BENCHMARK = "SPY";

/**
 * Broad-market index funds. For the diversification score we "look through"
 * them: a fund's weight counts as many small, sector-spread positions, so
 * 100% in VOO isn't scored like 100% in one company.
 */
export const BROAD_MARKET_FUNDS = new Set([
  "SPY", "VOO", "IVV", "SPLG", "VTI", "ITOT", "SCHB", "SCHX", "VV", "RSP",
  "VT", "VXUS", "VEA", "VWO", "IEFA", "IEMG", "IWM", "IJH", "IJR", "DIA", "VTV", "VUG",
]);
const LOOK_THROUGH_POSITIONS = 25;
const LOOK_THROUGH_SECTORS = 10;

// ---------------------------------------------------------------------------
// Basic statistics
// ---------------------------------------------------------------------------

export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN;
}

/** Sample standard deviation (n − 1). */
export function stdev(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
}

export function covariance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return NaN;
  const ma = mean(a.slice(0, n));
  const mb = mean(b.slice(0, n));
  let s = 0;
  for (let i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb);
  return s / (n - 1);
}

export function correlation(a: number[], b: number[]): number {
  const sa = stdev(a);
  const sb = stdev(b);
  if (!(sa > 0) || !(sb > 0)) return NaN;
  return covariance(a, b) / (sa * sb);
}

/** Simple daily returns from a close series. */
export function dailyReturns(closes: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0) out.push(closes[i] / closes[i - 1] - 1);
  }
  return out;
}

/** Closes for each symbol on the timestamps EVERY symbol shares (oldest → newest). */
export function alignCloses(candlesBySymbol: Record<string, Candle[]>, symbols: string[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (symbols.length === 0) return out;
  const maps = symbols.map((s) => new Map((candlesBySymbol[s] ?? []).map((c) => [c.t, c.c])));
  const times = (candlesBySymbol[symbols[0]] ?? [])
    .map((c) => c.t)
    .filter((t) => maps.every((m) => m.has(t)))
    .sort((a, b) => a - b);
  symbols.forEach((s, k) => (out[s] = times.map((t) => maps[k].get(t)!)));
  return out;
}

// ---------------------------------------------------------------------------
// Risk / return ratios for one value series
// ---------------------------------------------------------------------------

export interface RiskStats {
  /** compound annual growth rate over the window */
  annualReturn: number;
  /** annualized standard deviation of daily returns */
  volatility: number;
  /** (excess return) ÷ volatility, annualized */
  sharpe: number;
  /** excess return ÷ downside deviation, annualized */
  sortino: number;
  /** worst peak-to-trough fall, as a negative fraction (e.g. −0.23) */
  maxDrawdown: number;
  /** number of trading days measured */
  days: number;
}

/**
 * `periodsPerYear` is how many observations make a year: 252 for daily
 * trading data (the default). Pass the measured value when the spacing isn't
 * daily (e.g. demo data) — see periodsPerYearOf.
 */
export function riskStats(values: number[], riskFree = RISK_FREE_RATE, periodsPerYear = TRADING_DAYS): RiskStats | null {
  if (values.length < 30 || values.some((v) => !(v > 0))) return null;
  const r = dailyReturns(values);
  const days = r.length;
  const years = days / periodsPerYear;
  const annualReturn = (values[values.length - 1] / values[0]) ** (1 / years) - 1;
  const sd = stdev(r);
  const volatility = sd * Math.sqrt(periodsPerYear);
  const rfPeriod = riskFree / periodsPerYear;
  const excess = r.map((x) => x - rfPeriod);
  const sharpe = sd > 0 ? (mean(excess) / sd) * Math.sqrt(periodsPerYear) : NaN;
  const downside = Math.sqrt(excess.reduce((s, x) => s + Math.min(0, x) ** 2, 0) / excess.length);
  const sortino = downside > 0 ? (mean(excess) / downside) * Math.sqrt(periodsPerYear) : NaN;
  return { annualReturn, volatility, sharpe, sortino, maxDrawdown: maxDrawdown(values), days };
}

const YEAR_MS = 365.25 * 86_400_000;

/**
 * Observations per year implied by a series' timestamps: ~252 for daily
 * trading bars (weekends/holidays excluded), ~52 for weekly. Falls back to 252
 * when the span is too short to tell.
 */
export function periodsPerYearOf(times: number[]): number {
  if (times.length < 3) return TRADING_DAYS;
  const span = times[times.length - 1] - times[0];
  if (!(span > 0)) return TRADING_DAYS;
  return (times.length - 1) / (span / YEAR_MS);
}

export function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const v of values) {
    peak = Math.max(peak, v);
    if (peak > 0) worst = Math.min(worst, v / peak - 1);
  }
  return worst;
}

/** Sensitivity to the benchmark: 1.2 ≈ moves 1.2% when the benchmark moves 1%. */
export function beta(asset: number[], bench: number[]): number {
  const v = covariance(bench, bench);
  return v > 0 ? covariance(asset, bench) / v : NaN;
}

// ---------------------------------------------------------------------------
// Diversification
// ---------------------------------------------------------------------------

export interface HoldingInput {
  symbol: string;
  /** fraction of portfolio market value (all weights sum to ~1) */
  weight: number;
  sector?: string;
}

export interface DiversificationResult {
  /** 0–100 */
  score: number;
  label: "Concentrated" | "Moderately diversified" | "Well diversified";
  /** "Equivalent number of equal-size positions" (1 ÷ Σw²), after fund look-through */
  effectivePositions: number;
  /** Same idea across sectors */
  effectiveSectors: number;
  /** Value-weighted average correlation between holdings; NaN if no price history */
  avgCorrelation: number;
  /** each component 0–1 */
  components: { positions: number; sectors: number; correlation: number | null };
  largest: { symbol: string; weight: number } | null;
  sectorWeights: { sector: string; weight: number }[];
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Sector bucket for a holding: broad funds and unknowns get their own labels. */
export function sectorOf(h: HoldingInput): string {
  if (BROAD_MARKET_FUNDS.has(h.symbol.toUpperCase())) return "Broad-market funds";
  return h.sector && h.sector.trim() ? h.sector.trim() : "Unclassified";
}

/**
 * Score = 100 × weighted blend of three 0–1 components:
 *  - positions (35%): effective positions, 1 → 0, 15+ → 1
 *  - sectors (30%): effective sectors, 1 → 0, 6+ → 1
 *  - correlation (35%): 1 − average pairwise correlation (when history exists)
 * Without price history the correlation part is left out and the other two are
 * re-weighted, so the score still reflects what we know.
 */
export function diversification(
  holdings: HoldingInput[],
  pairCorrelation?: (a: string, b: string) => number,
): DiversificationResult {
  const hs = holdings.filter((h) => h.weight > 0);
  const total = hs.reduce((s, h) => s + h.weight, 0);
  if (hs.length === 0 || !(total > 0)) {
    return {
      score: 0, label: "Concentrated", effectivePositions: 0, effectiveSectors: 0, avgCorrelation: NaN,
      components: { positions: 0, sectors: 0, correlation: null }, largest: null, sectorWeights: [],
    };
  }
  const w = hs.map((h) => ({ ...h, weight: h.weight / total }));

  // Position concentration with broad-fund look-through.
  let hhi = 0;
  for (const h of w) {
    hhi += BROAD_MARKET_FUNDS.has(h.symbol.toUpperCase())
      ? LOOK_THROUGH_POSITIONS * (h.weight / LOOK_THROUGH_POSITIONS) ** 2
      : h.weight ** 2;
  }
  const effectivePositions = 1 / hhi;

  // Sector concentration (funds spread over many sectors).
  const sectorMap = new Map<string, number>();
  for (const h of w) sectorMap.set(sectorOf(h), (sectorMap.get(sectorOf(h)) ?? 0) + h.weight);
  let sectorHhi = 0;
  for (const [sector, sw] of sectorMap) {
    sectorHhi += sector === "Broad-market funds" ? LOOK_THROUGH_SECTORS * (sw / LOOK_THROUGH_SECTORS) ** 2 : sw ** 2;
  }
  const effectiveSectors = 1 / sectorHhi;

  // Value-weighted average pairwise correlation.
  let num = 0;
  let den = 0;
  if (pairCorrelation) {
    for (let i = 0; i < w.length; i++) {
      for (let j = i + 1; j < w.length; j++) {
        const rho = pairCorrelation(w[i].symbol, w[j].symbol);
        if (Number.isFinite(rho)) {
          num += w[i].weight * w[j].weight * rho;
          den += w[i].weight * w[j].weight;
        }
      }
    }
  }
  const avgCorrelation = den > 0 ? num / den : NaN;

  const positions = clamp01((effectivePositions - 1) / 14);
  const sectors = clamp01((effectiveSectors - 1) / 5);
  const corr = Number.isFinite(avgCorrelation) ? clamp01(1 - avgCorrelation) : null;
  // A single holding can't be diversified, whatever its history looks like.
  const correlationPart = w.length === 1 && !BROAD_MARKET_FUNDS.has(w[0].symbol.toUpperCase()) ? 0 : corr;

  const raw =
    correlationPart === null
      ? (0.35 * positions + 0.3 * sectors) / 0.65
      : 0.35 * positions + 0.3 * sectors + 0.35 * correlationPart;
  const score = Math.round(100 * raw);
  const largest = [...w].sort((a, b) => b.weight - a.weight)[0];

  return {
    score,
    label: score >= 70 ? "Well diversified" : score >= 40 ? "Moderately diversified" : "Concentrated",
    effectivePositions,
    effectiveSectors,
    avgCorrelation,
    components: { positions, sectors, correlation: correlationPart },
    largest: { symbol: largest.symbol, weight: largest.weight },
    sectorWeights: [...sectorMap].map(([sector, weight]) => ({ sector, weight })).sort((a, b) => b.weight - a.weight),
  };
}

// ---------------------------------------------------------------------------
// Everything together
// ---------------------------------------------------------------------------

export interface HoldingRisk {
  symbol: string;
  weight: number;
  volatility: number;
  beta: number;
  /** share of total portfolio variance this holding accounts for (sums to 1) */
  riskShare: number;
}

export interface PortfolioAnalytics {
  diversification: DiversificationResult;
  /** null until every holding (and the benchmark) has a year of history */
  portfolio: RiskStats | null;
  benchmark: RiskStats | null;
  /** portfolio vs benchmark */
  beta: number;
  benchmarkCorrelation: number;
  holdings: HoldingRisk[];
  /** symbols in matrix order + pairwise correlations */
  correlation: { symbols: string[]; matrix: number[][] };
  /** growth of $100, portfolio vs benchmark, on shared dates */
  growth: { t: number; portfolio: number; benchmark: number }[];
}

export function analyzePortfolio(input: {
  holdings: HoldingInput[];
  /** shares by symbol (current holdings) */
  shares: Record<string, number>;
  /** ~1 year of daily candles per symbol, incl. the benchmark */
  candles: Record<string, Candle[]>;
  riskFree?: number;
}): PortfolioAnalytics {
  const symbols = input.holdings.filter((h) => h.weight > 0).map((h) => h.symbol);
  const haveHistory = symbols.length > 0 && symbols.every((s) => (input.candles[s]?.length ?? 0) >= 30);

  const aligned = haveHistory ? alignCloses(input.candles, symbols) : {};
  const rets: Record<string, number[]> = {};
  for (const s of Object.keys(aligned)) rets[s] = dailyReturns(aligned[s]);
  const pairCorrelation = haveHistory ? (a: string, b: string) => correlation(rets[a], rets[b]) : undefined;

  const div = diversification(input.holdings, pairCorrelation);

  // Portfolio value series (current shares through the year) and benchmark.
  const series = haveHistory
    ? portfolioSeries(Object.fromEntries(symbols.map((s) => [s, input.shares[s] ?? 0])), input.candles)
    : [];
  const benchCandles = input.candles[BENCHMARK] ?? [];
  const benchMap = new Map(benchCandles.map((c) => [c.t, c.c]));
  const shared = series.filter((p) => benchMap.has(p.t));
  const pv = shared.map((p) => p.value);
  const bv = shared.map((p) => benchMap.get(p.t)!);

  const ppy = periodsPerYearOf(shared.map((p) => p.t));
  const portfolio = riskStats(pv, input.riskFree, ppy);
  const benchmark = riskStats(bv, input.riskFree, ppy);
  const pr = dailyReturns(pv);
  const br = dailyReturns(bv);

  // Per-holding risk + contribution to variance (w_i · (Σw)_i ÷ σ²).
  const w = new Map(input.holdings.map((h) => [h.symbol, h.weight]));
  const wsum = symbols.reduce((s, x) => s + (w.get(x) ?? 0), 0) || 1;
  const holdings: HoldingRisk[] = symbols.map((s) => ({
    symbol: s,
    weight: (w.get(s) ?? 0) / wsum,
    volatility: haveHistory ? stdev(rets[s]) * Math.sqrt(ppy) : NaN,
    beta: haveHistory && benchCandles.length ? betaOnShared(input.candles[s], benchCandles) : NaN,
    riskShare: NaN,
  }));
  if (haveHistory) {
    const cov = (a: string, b: string) => covariance(rets[a], rets[b]);
    const marginal = holdings.map((hi) => holdings.reduce((s, hj) => s + hj.weight * cov(hi.symbol, hj.symbol), 0));
    const variance = holdings.reduce((s, h, i) => s + h.weight * marginal[i], 0);
    if (variance > 0) holdings.forEach((h, i) => (h.riskShare = (h.weight * marginal[i]) / variance));
  }
  holdings.sort((a, b) => b.weight - a.weight);

  const order = holdings.map((h) => h.symbol);
  const matrix = order.map((a) => order.map((b) => (a === b ? 1 : haveHistory ? correlation(rets[a], rets[b]) : NaN)));

  const growth =
    pv.length > 1 ? shared.map((p, i) => ({ t: p.t, portfolio: (100 * pv[i]) / pv[0], benchmark: (100 * bv[i]) / bv[0] })) : [];

  return {
    diversification: div,
    portfolio,
    benchmark,
    beta: pr.length > 30 ? beta(pr, br) : NaN,
    benchmarkCorrelation: pr.length > 30 ? correlation(pr, br) : NaN,
    holdings,
    correlation: { symbols: order, matrix },
    growth,
  };
}

function betaOnShared(asset: Candle[], bench: Candle[]): number {
  const a = alignCloses({ A: asset, B: bench }, ["A", "B"]);
  const ra = dailyReturns(a.A);
  return ra.length > 30 ? beta(ra, dailyReturns(a.B)) : NaN;
}
