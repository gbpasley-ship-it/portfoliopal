"use client";

import type { Holding, Trade } from "./types";
import type { VisitSnapshot } from "./since-last";
import { cleanTrade, isValidHolding, isValidTrade } from "./backup";
import { holdingsToTrades } from "./ledger";
import { parseChartCache, type ChartCache } from "../chart-cache";

/**
 * Manual-entry v1: holdings live in the browser (localStorage), not on a
 * server. This is the honest privacy story — nothing about your positions
 * leaves your machine — and it sidesteps account-linking cost/compliance.
 */
const STORAGE_KEY = "perch.holdings.v1";

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function loadHoldings(): Holding[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHolding);
  } catch {
    return [];
  }
}

export function saveHoldings(holdings: Holding[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(holdings));
    window.localStorage.setItem(CHANGED_KEY, String(Date.now()));
  } catch {
    // storage full / unavailable — non-fatal for a demo
  }
}

export function hasStoredHoldings(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(STORAGE_KEY) !== null;
}

/** "Since you last checked" snapshot — prices at the last visit, browser-only. */
const VISIT_KEY = "perch.lastVisit.v1";

export function loadVisitSnapshot(): VisitSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VISIT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<VisitSnapshot>;
    if (typeof v.t !== "number" || !v.prices || typeof v.prices !== "object") return null;
    return { t: v.t, prices: v.prices as Record<string, number> };
  } catch {
    return null;
  }
}

export function saveVisitSnapshot(snapshot: VisitSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VISIT_KEY, JSON.stringify(snapshot));
  } catch {
    // non-fatal
  }
}

/** Backup bookkeeping: when holdings last changed, last backup, reminder snooze. */
const CHANGED_KEY = "perch.holdingsChangedAt.v1";
const BACKUP_KEY = "perch.lastBackupAt.v1";
const SNOOZE_KEY = "perch.backupSnoozedUntil.v1";

export interface BackupMeta {
  holdingsChangedAt: number | null;
  lastBackupAt: number | null;
  snoozedUntil: number | null;
}

function readNum(key: string): number | null {
  try {
    const v = Number(window.localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function loadBackupMeta(): BackupMeta {
  if (typeof window === "undefined") return { holdingsChangedAt: null, lastBackupAt: null, snoozedUntil: null };
  return { holdingsChangedAt: readNum(CHANGED_KEY), lastBackupAt: readNum(BACKUP_KEY), snoozedUntil: readNum(SNOOZE_KEY) };
}

export function markBackedUp(at: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BACKUP_KEY, String(at));
    window.localStorage.removeItem(SNOOZE_KEY);
  } catch {
    // non-fatal
  }
}

export function snoozeBackupReminder(until: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SNOOZE_KEY, String(until));
  } catch {
    // non-fatal
  }
}

/**
 * Trade ledger — the source of truth since v2. On first load after the
 * upgrade, existing holdings are migrated into opening buy trades (the old
 * holdings key is left untouched as a safety net).
 */
const TRADES_KEY = "perch.trades.v1";
/**
 * Several components load the portfolio independently; whichever loads first
 * performs the migration. Remember it for the whole page load so every
 * instance (incl. the one showing the notice) reports it.
 */
let migratedThisPageLoad = false;

export function loadTrades(): { trades: Trade[]; migrated: boolean } {
  if (typeof window === "undefined") return { trades: [], migrated: false };
  try {
    const raw = window.localStorage.getItem(TRADES_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      return {
        trades: Array.isArray(parsed) ? parsed.filter(isValidTrade).map(cleanTrade) : [],
        migrated: migratedThisPageLoad,
      };
    }
    const legacy = loadHoldings();
    if (legacy.length === 0) return { trades: [], migrated: false };
    const trades = holdingsToTrades(legacy);
    window.localStorage.setItem(TRADES_KEY, JSON.stringify(trades));
    migratedThisPageLoad = true;
    return { trades, migrated: true };
  } catch {
    return { trades: [], migrated: false };
  }
}

export function saveTrades(trades: Trade[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TRADES_KEY, JSON.stringify(trades));
    window.localStorage.setItem(CHANGED_KEY, String(Date.now()));
  } catch {
    // storage full / unavailable — non-fatal
  }
}

export function hasStoredPortfolio(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(TRADES_KEY) !== null || window.localStorage.getItem(STORAGE_KEY) !== null;
}

/** User-entered option prices ("marks"), per contract key — a valuation input, not a trade. */
const MARKS_KEY = "perch.optionMarks.v1";

export interface OptionMark {
  /** per-share price */
  price: number;
  /** ms epoch when entered */
  at: number;
}

export function loadOptionMarks(): Record<string, OptionMark> {
  if (typeof window === "undefined") return {};
  try {
    const raw = JSON.parse(window.localStorage.getItem(MARKS_KEY) ?? "{}") as Record<string, OptionMark>;
    const out: Record<string, OptionMark> = {};
    for (const [k, v] of Object.entries(raw ?? {})) {
      if (v && Number.isFinite(v.price) && v.price >= 0 && Number.isFinite(v.at)) out[k] = { price: v.price, at: v.at };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveOptionMarks(marks: Record<string, OptionMark>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MARKS_KEY, JSON.stringify(marks));
  } catch {
    // non-fatal
  }
}

/**
 * Saved chart candles (see `lib/chart-cache.ts`): market data only, kept so a
 * returning visitor sees their chart instantly instead of waiting on the free
 * tier. Read once per page load and kept in memory.
 */
const CHART_CACHE_KEY = "perch.chartCache.v1";
let chartCacheMemo: ChartCache | null = null;

export function loadChartCache(): ChartCache {
  if (chartCacheMemo) return chartCacheMemo;
  if (typeof window === "undefined") return {};
  try {
    chartCacheMemo = parseChartCache(JSON.parse(window.localStorage.getItem(CHART_CACHE_KEY) ?? "{}"));
  } catch {
    chartCacheMemo = {};
  }
  return chartCacheMemo;
}

export function saveChartCache(cache: ChartCache): void {
  chartCacheMemo = cache;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHART_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full: the cache is a convenience — drop it rather than crowd out holdings.
    try {
      window.localStorage.removeItem(CHART_CACHE_KEY);
    } catch {}
  }
}

export function clearChartCache(): void {
  chartCacheMemo = {};
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CHART_CACHE_KEY);
  } catch {}
}
