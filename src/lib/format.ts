/** Formatting helpers. Keep all number/date presentation logic here. */
import type { RangeKey } from "./market/types";

export function formatCurrency(
  value: number,
  opts: { decimals?: number; compact?: boolean } = {},
): string {
  const { decimals = 2, compact = false } = opts;
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: compact ? "compact" : "standard",
    minimumFractionDigits: compact ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatSignedCurrency(value: number, opts?: { decimals?: number }): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${formatCurrency(Math.abs(value), opts)}`;
}

/** value is a fraction: 0.0123 -> "1.23%" */
export function formatPercent(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(decimals)}%`;
}

export function formatSignedPercent(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${(Math.abs(value) * 100).toFixed(decimals)}%`;
}

export function formatShares(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 1e6) / 1e6;
  return rounded.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatRelativeTime(ms: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(ms);
}

const ET = "America/New_York";
const etFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: ET, ...opts });
const CHART_TIME = {
  time: etFmt({ hour: "numeric", minute: "2-digit" }),
  dayTime: etFmt({ weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
  day: etFmt({ weekday: "short", month: "short", day: "numeric" }),
  date: etFmt({ month: "short", day: "numeric", year: "numeric" }),
};

/**
 * The crosshair label under a chart: as precise as the timeframe needs, in
 * market time (ET) — "10:35 AM ET" on intraday charts, "Tue, Oct 27, 10:30 AM ET"
 * on 4H/1W, "Tue, Oct 27" on 1M, "Oct 27, 2026" on 1Y, "Week of Oct 26, 2026" on MAX.
 */
export function formatChartTime(t: number, range: RangeKey): string {
  if (!Number.isFinite(t)) return "";
  switch (range) {
    case "5M":
    case "10M":
    case "30M":
    case "1H":
    case "1D":
      return `${CHART_TIME.time.format(t)} ET`;
    case "4H":
    case "1W":
      return `${CHART_TIME.dayTime.format(t)} ET`;
    case "1M":
      return CHART_TIME.day.format(t);
    case "1Y":
      return CHART_TIME.date.format(t);
    case "MAX":
      return `Week of ${CHART_TIME.date.format(t)}`;
  }
}
