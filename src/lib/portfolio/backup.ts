/**
 * Backup / export / restore. Holdings live only in this browser
 * (localStorage), so clearing site data would wipe them — a downloadable
 * backup is the user's safety net. Pure (no IO) and tested; the browser
 * download/upload plumbing lives in the UI.
 *
 * Two formats:
 *  - JSON backup: exact, versioned, restorable here ("perch-backup-YYYY-MM-DD.json")
 *  - CSV export: spreadsheet-friendly, and uses the same columns as Perch's CSV
 *    import template, so it round-trips through Import too.
 */
import type { Holding } from "./types";

export const BACKUP_APP = "perch";
export const BACKUP_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  version: number;
  /** ISO timestamp */
  exportedAt: string;
  holdings: Holding[];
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

export function makeBackup(holdings: Holding[], now: Date): BackupFile {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    holdings: holdings.map((h) => ({ ...h })),
  };
}

export function backupFilename(now: Date, ext: "json" | "csv"): string {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return ext === "json" ? `perch-backup-${d}.json` : `perch-holdings-${d}.csv`;
}

export type ParsedBackup =
  | { ok: true; exportedAt: string | null; holdings: Holding[]; skipped: number }
  | { ok: false; error: string };

/** Reads a backup file's text. Rejects anything that isn't a Perch backup. */
export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return { ok: false, error: "That file isn't a Perch backup (it's not valid JSON). For a spreadsheet, use Import → CSV." };
  }
  // Accept the backup object, or a bare holdings array (e.g. hand-edited).
  const obj = (data && typeof data === "object" ? data : null) as Partial<BackupFile> | null;
  const list: unknown = Array.isArray(data) ? data : obj?.holdings;
  if (!Array.isArray(data)) {
    if (!obj || obj.app !== BACKUP_APP) return { ok: false, error: "That file isn't a Perch backup." };
    if (typeof obj.version !== "number" || obj.version > BACKUP_VERSION) {
      return { ok: false, error: "This backup was made by a newer version of Perch. Reload the page and try again." };
    }
  }
  if (!Array.isArray(list)) return { ok: false, error: "That backup has no holdings in it." };

  const seen = new Set<string>();
  const holdings: Holding[] = [];
  let skipped = 0;
  for (const item of list) {
    if (!isValidHolding(item) || seen.has(item.id)) {
      skipped++;
      continue;
    }
    seen.add(item.id);
    holdings.push({
      id: item.id,
      symbol: item.symbol.trim().toUpperCase(),
      shares: item.shares,
      entryPrice: item.entryPrice,
      entryDate: item.entryDate,
      ...(typeof item.note === "string" ? { note: item.note } : {}),
    });
  }
  if (holdings.length === 0) return { ok: false, error: "No valid holdings found in that backup." };
  return { ok: true, exportedAt: typeof obj?.exportedAt === "string" ? obj.exportedAt : null, holdings, skipped };
}

/**
 * Restore: "replace" swaps everything for the backup; "merge" keeps current
 * holdings and adds backup lots that aren't already here (matched by id).
 */
export function restoreHoldings(current: Holding[], backup: Holding[], mode: "replace" | "merge"): Holding[] {
  if (mode === "replace") return backup.map((h) => ({ ...h }));
  const have = new Set(current.map((h) => h.id));
  return [...current, ...backup.filter((h) => !have.has(h.id)).map((h) => ({ ...h }))];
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
