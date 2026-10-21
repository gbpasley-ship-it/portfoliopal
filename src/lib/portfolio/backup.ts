/**
 * Backup / export / restore. Holdings live only in this browser
 * (localStorage), so clearing site data would wipe them — a downloadable
 * backup is the user's safety net. Pure (no IO) and tested; the browser
 * download/upload plumbing lives in the UI.
 *
 * Formats:
 *  - JSON backup: exact, versioned, restorable here ("perch-backup-YYYY-MM-DD.json").
 *    v2 stores the trade ledger; v1 files (holdings only) still restore — each
 *    lot becomes an opening buy trade.
 *  - Positions CSV: open lots in Perch's import-template columns (round-trips
 *    through Import).
 *  - Trades CSV: the full ledger, for spreadsheets/records.
 */
import { holdingsToTrades } from "./ledger";
import type { Holding, StockTrade, Trade } from "./types";

export const BACKUP_APP = "perch";
export const BACKUP_VERSION = 2;

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  /** ISO timestamp */
  exportedAt: string;
  trades: Trade[];
}

export function isValidHolding(value: unknown): value is Holding {
  if (!value || typeof value !== "object") return false;
  const h = value as Record<string, unknown>;
  return (
    typeof h.id === "string" &&
    typeof h.symbol === "string" &&
    h.symbol.trim() !== "" &&
    typeof h.shares === "number" &&
    Number.isFinite(h.shares) &&
    typeof h.entryPrice === "number" &&
    Number.isFinite(h.entryPrice) &&
    typeof h.entryDate === "string"
  );
}

export function isValidTrade(value: unknown): value is StockTrade {
  if (!value || typeof value !== "object") return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.id === "string" &&
    t.kind === "stock" &&
    typeof t.symbol === "string" &&
    t.symbol.trim() !== "" &&
    (t.side === "buy" || t.side === "sell") &&
    typeof t.shares === "number" &&
    Number.isFinite(t.shares) &&
    t.shares > 0 &&
    typeof t.price === "number" &&
    Number.isFinite(t.price) &&
    t.price >= 0 &&
    (t.fees === undefined || (typeof t.fees === "number" && Number.isFinite(t.fees) && t.fees >= 0)) &&
    typeof t.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.date)
  );
}

/** Copy of a valid trade with only known fields (drops anything unexpected). */
export function cleanTrade(t: StockTrade): StockTrade {
  return {
    id: t.id,
    kind: "stock",
    symbol: t.symbol.trim().toUpperCase(),
    side: t.side,
    shares: t.shares,
    price: t.price,
    ...(t.fees ? { fees: t.fees } : {}),
    date: t.date,
    ...(typeof t.note === "string" && t.note ? { note: t.note } : {}),
  };
}

export function makeBackup(trades: Trade[], now: Date): BackupFile {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    trades: trades.map((t) => ({ ...t })),
  };
}

export function backupFilename(now: Date, kind: "json" | "csv" | "trades"): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return kind === "json" ? `perch-backup-${d}.json` : kind === "csv" ? `perch-holdings-${d}.csv` : `perch-trades-${d}.csv`;
}

export type ParsedBackup =
  | { ok: true; exportedAt: string | null; trades: Trade[]; skipped: number; fromVersion: number }
  | { ok: false; error: string };

/**
 * Reads a backup file's text. Accepts v2 (trades), v1 (holdings → opening buy
 * trades) or a bare array of either. Rejects anything that isn't a Perch backup.
 */
export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { ok: false, error: "That file isn't a Perch backup (it's not valid JSON). For a spreadsheet, use Import → CSV." };
  }
  const obj = (data && typeof data === "object" && !Array.isArray(data) ? data : null) as
    | (Partial<BackupFile> & { holdings?: unknown })
    | null;
  if (!Array.isArray(data)) {
    if (!obj || obj.app !== BACKUP_APP) return { ok: false, error: "That file isn't a Perch backup." };
    if (typeof obj.version !== "number" || obj.version > BACKUP_VERSION) {
      return { ok: false, error: "This backup was made by a newer version of Perch. Reload the page and try again." };
    }
  }
  const list: unknown = Array.isArray(data) ? data : Array.isArray(obj?.trades) ? obj.trades : obj?.holdings;
  if (!Array.isArray(list)) return { ok: false, error: "That backup has no holdings or trades in it." };

  // v1 / holdings arrays are recognised by their shape.
  const looksLikeHoldings = list.some((x) => x && typeof x === "object" && "entryPrice" in x);
  const seen = new Set<string>();
  const trades: Trade[] = [];
  let skipped = 0;
  for (const item of list) {
    if (looksLikeHoldings) {
      if (!isValidHolding(item) || seen.has(item.id)) {
        skipped++;
        continue;
      }
      seen.add(item.id);
      trades.push(...holdingsToTrades([item]));
    } else {
      if (!isValidTrade(item) || seen.has(item.id)) {
        skipped++;
        continue;
      }
      seen.add(item.id);
      trades.push(cleanTrade(item));
    }
  }
  if (trades.length === 0) return { ok: false, error: "No valid holdings or trades found in that backup." };
  return {
    ok: true,
    exportedAt: typeof obj?.exportedAt === "string" ? obj.exportedAt : null,
    trades,
    skipped,
    fromVersion: looksLikeHoldings ? 1 : 2,
  };
}

/**
 * Restore: "replace" swaps everything for the backup; "merge" keeps current
 * trades and adds backup trades that aren't already here (matched by id).
 */
export function restoreTrades(current: Trade[], backup: Trade[], mode: "replace" | "merge"): Trade[] {
  if (mode === "replace") return backup.map((t) => ({ ...t }));
  const have = new Set(current.map((t) => t.id));
  return [...current, ...backup.filter((t) => !have.has(t.id)).map((t) => ({ ...t }))];
}

const csvField = (v: string | number): string => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV in Perch's import-template columns (round-trips through Import). */
export function holdingsToCsv(holdings: Holding[]): string {
  const rows = [["Symbol", "Shares", "Cost Per Share", "Purchase Date"]];
  for (const h of holdings) rows.push([h.symbol, String(h.shares), String(h.entryPrice), h.entryDate]);
  return rows.map((r) => r.map(csvField).join(",")).join("\n") + "\n";
}

/** The full ledger as CSV (one row per trade, oldest first). */
export function tradesToCsv(trades: Trade[]): string {
  const rows = [["Date", "Action", "Symbol", "Shares", "Price", "Fees", "Note"]];
  const sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date));
  for (const t of sorted) {
    rows.push([t.date, t.side === "buy" ? "Buy" : "Sell", t.symbol, String(t.shares), String(t.price), String(t.fees ?? 0), t.note ?? ""]);
  }
  return rows.map((r) => r.map(csvField).join(",")).join("\n") + "\n";
}

export const BACKUP_REMINDER_DAYS = 7;

/**
 * Nudge the user to back up when they have holdings that aren't in a backup
 * yet: never backed up, or changed since the last backup — and not snoozed.
 */
export function needsBackupReminder(opts: {
  holdingsCount: number;
  lastBackupAt: number | null;
  holdingsChangedAt: number | null;
  snoozedUntil: number | null;
  now: number;
}): boolean {
  const { holdingsCount, lastBackupAt, holdingsChangedAt, snoozedUntil, now } = opts;
  if (holdingsCount === 0) return false;
  if (snoozedUntil !== null && now < snoozedUntil) return false;
  if (lastBackupAt === null) return true;
  return holdingsChangedAt !== null && holdingsChangedAt > lastBackupAt;
}
