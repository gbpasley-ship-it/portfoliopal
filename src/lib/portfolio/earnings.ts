/**
 * Earnings calendar for the user's holdings: what reports soon, and what
 * just reported vs expectations. Pure and tested. Descriptive only — "beat"
 * and "missed" describe the reported number vs the consensus estimate, not
 * whether that's good for the stock.
 */
import type { EarningsEvent } from "@/lib/market/types";

export const UPCOMING_DAYS = 45;
export const RECENT_DAYS = 14;
/** |surprise| under this counts as "in line" */
const IN_LINE = 0.01;

export interface UpcomingEarnings extends EarningsEvent {
  /** calendar days from today (0 = today) */
  daysAway: number;
  /** fraction of the portfolio's market value, if known */
  weight?: number;
}

export interface ReportedEarnings extends EarningsEvent {
  daysAgo: number;
  /** (actual − estimate) ÷ |estimate|; undefined without both numbers */
  surprise?: number;
  outcome?: "beat" | "missed" | "in line";
  weight?: number;
}

/** "YYYY-MM-DD" for a moment in US-market (New York) time — the calendar the dates use. */
export function marketDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Whole calendar days from `from` to `to` (both "YYYY-MM-DD"). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const HOUR_ORDER = { bmo: 0, dmh: 1, amc: 2, "": 3 } as const;

export function timingLabel(hour: EarningsEvent["hour"]): string {
  return hour === "bmo" ? "Before open" : hour === "amc" ? "After close" : hour === "dmh" ? "During market hours" : "Time not announced";
}

export function surpriseOf(e: Pick<EarningsEvent, "epsActual" | "epsEstimate">): number | undefined {
  if (e.epsActual === undefined || e.epsEstimate === undefined || e.epsEstimate === 0) return undefined;
  return (e.epsActual - e.epsEstimate) / Math.abs(e.epsEstimate);
}

export function buildEarningsCalendar(
  events: EarningsEvent[],
  opts: { today: string; weights?: Record<string, number>; upcomingDays?: number; recentDays?: number },
): { upcoming: UpcomingEarnings[]; recent: ReportedEarnings[] } {
  const { today, weights = {}, upcomingDays = UPCOMING_DAYS, recentDays = RECENT_DAYS } = opts;
  const upcoming: UpcomingEarnings[] = [];
  const recent: ReportedEarnings[] = [];

  for (const e of events) {
    const d = daysBetween(today, e.date);
    const weight = weights[e.symbol];
    // Today's release counts as upcoming until results are published.
    if (d >= 0 && d <= upcomingDays && e.epsActual === undefined) {
      upcoming.push({ ...e, daysAway: d, weight });
    } else if (d <= 0 && -d <= recentDays && e.epsActual !== undefined) {
      const surprise = surpriseOf(e);
      recent.push({
        ...e,
        daysAgo: d === 0 ? 0 : -d, // avoid −0 for today's results
        weight,
        surprise,
        outcome: surprise === undefined ? undefined : Math.abs(surprise) < IN_LINE ? "in line" : surprise > 0 ? "beat" : "missed",
      });
    }
  }

  upcoming.sort((a, b) => a.date.localeCompare(b.date) || HOUR_ORDER[a.hour] - HOUR_ORDER[b.hour] || a.symbol.localeCompare(b.symbol));
  recent.sort((a, b) => b.date.localeCompare(a.date) || a.symbol.localeCompare(b.symbol));
  return { upcoming, recent };
}

export function relativeDay(daysAway: number): string {
  if (daysAway === 0) return "Today";
  if (daysAway === 1) return "Tomorrow";
  return `In ${daysAway} days`;
}
