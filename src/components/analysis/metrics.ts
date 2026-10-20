/**
 * Display helpers + plain-English copy for the analytics. Descriptions explain
 * what a number means; they never say what to do about it.
 */
import { RISK_FREE_RATE } from "@/lib/portfolio/analytics";

export const fmtPct = (x: number, digits = 1) =>
  Number.isFinite(x) ? `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(digits)}%` : "—";
export const fmtSignedPct = (x: number, digits = 1) =>
  Number.isFinite(x) ? `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(digits)}%` : "—";
export const fmtNum = (x: number, digits = 2) => (Number.isFinite(x) ? (x < 0 ? "−" : "") + Math.abs(x).toFixed(digits) : "—");

export type MetricKey = "sharpe" | "sortino" | "volatility" | "maxDrawdown" | "beta" | "annualReturn";

export const METRIC_INFO: Record<MetricKey, { label: string; short: string; long: string }> = {
  annualReturn: {
    label: "1-year return",
    short: "Past-year return",
    long: "How much your current holdings gained or lost over the past year, if you'd held these exact shares the whole time.",
  },
  sharpe: {
    label: "Sharpe ratio",
    short: "Return per unit of risk",
    long: `Return earned above a ~${(RISK_FREE_RATE * 100).toFixed(0)}% safe rate (short-term Treasuries), divided by how bumpy the ride was. Higher means more reward for the risk taken; around 1 is commonly considered good, and below 0 means a safe Treasury did better.`,
  },
  sortino: {
    label: "Sortino ratio",
    short: "Return per unit of downside",
    long: "Like Sharpe, but only counts the down days as risk — upside swings aren't penalized. Useful when a portfolio's big moves are mostly upward.",
  },
  volatility: {
    label: "Volatility",
    short: "Typical yearly swing",
    long: "How much the value typically moves over a year (annualized standard deviation). Bigger numbers mean a bumpier ride, in both directions.",
  },
  maxDrawdown: {
    label: "Max drawdown",
    short: "Worst drop from a high",
    long: "The biggest fall from a high point to a later low over the past year — the worst stretch you'd have sat through.",
  },
  beta: {
    label: "Beta",
    short: "Moves vs the S&P 500",
    long: "How much your portfolio tends to move when the S&P 500 moves 1%. A beta of 1.3 means roughly 1.3% for every 1% the market moves; below 1 means calmer than the market.",
  },
};

export function metricValue(key: MetricKey, v: number): string {
  if (key === "sharpe" || key === "sortino" || key === "beta") return fmtNum(v);
  if (key === "annualReturn") return fmtSignedPct(v);
  return fmtPct(v);
}

/** Tone for coloring a value (descriptive only: green = historically favorable). */
export function metricTone(key: MetricKey, v: number): "up" | "down" | "neutral" {
  if (!Number.isFinite(v)) return "neutral";
  if (key === "annualReturn") return v >= 0 ? "up" : "down";
  if (key === "sharpe" || key === "sortino") return v >= 1 ? "up" : v < 0 ? "down" : "neutral";
  return "neutral";
}

export const COMPONENT_INFO = {
  positions: {
    label: "Spread across positions",
    describe: (n: number) =>
      `Your money behaves like ~${n.toFixed(1)} equal-sized position${n >= 1.5 ? "s" : ""}. Broad index funds count as many positions.`,
  },
  sectors: {
    label: "Spread across sectors",
    describe: (n: number) => `Equivalent to ~${n.toFixed(1)} equally-weighted sector${n >= 1.5 ? "s" : ""}.`,
  },
  correlation: {
    label: "Independence of holdings",
    describe: (rho: number) =>
      Number.isFinite(rho)
        ? `On average your holdings move together with a correlation of ${rho.toFixed(2)} (1 = in lockstep, 0 = unrelated).`
        : "Needs a year of price history — loading.",
  },
};

export const METHOD_NOTE = `Ratios use the past year of daily prices for the holdings you own today, as if you'd held these exact shares all year — a hypothetical, not your actual trading history. Sharpe and Sortino assume a ${(RISK_FREE_RATE * 100).toFixed(0)}% risk-free rate. Beta and correlation are measured against the S&P 500 (SPY). Past behavior doesn't predict future results.`;
