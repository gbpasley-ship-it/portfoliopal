import { describe, expect, it } from "vitest";
import {
  backupFilename,
  holdingsToCsv,
  makeBackup,
  needsBackupReminder,
  parseBackup,
  restoreHoldings,
} from "./backup";
import { parseHoldingsCsv, rowsToHoldings } from "./import";
import type { Holding } from "./types";

const H: Holding[] = [
  { id: "a", symbol: "AAPL", shares: 10, entryPrice: 189.2, entryDate: "2025-01-15" },
  { id: "b", symbol: "BRK.B", shares: 2.5, entryPrice: 400, entryDate: "2024-11-20", note: 'gift, "from mom"' },
];
const NOW = new Date(2026, 9, 21, 9, 30);

describe("makeBackup / parseBackup", () => {
  it("round-trips exactly through JSON", () => {
    const text = JSON.stringify(makeBackup(H, NOW));
    const res = parseBackup(text);
    expect(res).toEqual({ ok: true, exportedAt: NOW.toISOString(), holdings: H, skipped: 0 });
  });

  it("names files by date", () => {
    expect(backupFilename(NOW, "json")).toBe("perch-backup-2026-10-21.json");
    expect(backupFilename(NOW, "csv")).toBe("perch-holdings-2026-10-21.csv");
  });

  it("rejects things that aren't Perch backups", () => {
    expect(parseBackup("Symbol,Shares\nAAPL,1")).toMatchObject({ ok: false, error: expect.stringContaining("CSV") });
    expect(parseBackup(JSON.stringify({ app: "other", holdings: H }))).toMatchObject({ ok: false });
    expect(parseBackup(JSON.stringify({ app: "perch", version: 99, holdings: H }))).toMatchObject({
      ok: false,
      error: expect.stringContaining("newer version"),
    });
    expect(parseBackup(JSON.stringify({ app: "perch", version: 1, holdings: [] }))).toMatchObject({ ok: false });
  });

  it("skips invalid or duplicate lots but keeps the good ones", () => {
    const res = parseBackup(
      JSON.stringify({
        app: "perch",
        version: 1,
        holdings: [H[0], { ...H[0] }, { id: "x", symbol: "", shares: 1, entryPrice: 1, entryDate: "2025-01-01" }, { id: "y" }],
      }),
    );
    expect(res).toMatchObject({ ok: true, skipped: 3 });
    if (res.ok) expect(res.holdings).toEqual([H[0]]);
  });

  it("accepts a bare holdings array and normalizes tickers", () => {
    const res = parseBackup(JSON.stringify([{ ...H[0], symbol: " aapl " }]));
    expect(res).toMatchObject({ ok: true, exportedAt: null });
    if (res.ok) expect(res.holdings[0].symbol).toBe("AAPL");
  });
});

describe("restoreHoldings", () => {
  const current: Holding[] = [{ id: "a", symbol: "AAPL", shares: 1, entryPrice: 1, entryDate: "2025-01-01" }];
  it("replace swaps everything", () => {
    expect(restoreHoldings(current, H, "replace")).toEqual(H);
  });
  it("merge adds only lots that aren't already here", () => {
    expect(restoreHoldings(current, H, "merge").map((h) => h.id)).toEqual(["a", "b"]);
    expect(restoreHoldings(current, H, "merge")[0].shares).toBe(1); // current kept
  });
});

describe("holdingsToCsv", () => {
  it("writes Perch's import columns and quotes when needed", () => {
    expect(holdingsToCsv(H)).toBe(
      "Symbol,Shares,Cost Per Share,Purchase Date\nAAPL,10,189.2,2025-01-15\nBRK.B,2.5,400,2024-11-20\n",
    );
  });

  it("round-trips through the real CSV importer", () => {
    const parsed = parseHoldingsCsv(holdingsToCsv(H), "2026-10-21");
    expect(parsed.error).toBeUndefined();
    expect(rowsToHoldings(parsed.rows)).toEqual(
      H.map(({ symbol, shares, entryPrice, entryDate }) => ({ symbol, shares, entryPrice, entryDate })),
    );
  });
});

describe("needsBackupReminder", () => {
  const base = { holdingsCount: 3, lastBackupAt: null, holdingsChangedAt: 100, snoozedUntil: null, now: 1_000 };
  it("nudges when never backed up", () => {
    expect(needsBackupReminder(base)).toBe(true);
  });
  it("is quiet with no holdings, while snoozed, or when the backup is current", () => {
    expect(needsBackupReminder({ ...base, holdingsCount: 0 })).toBe(false);
    expect(needsBackupReminder({ ...base, snoozedUntil: 2_000 })).toBe(false);
    expect(needsBackupReminder({ ...base, lastBackupAt: 500, holdingsChangedAt: 400 })).toBe(false);
  });
  it("nudges again after holdings change since the last backup", () => {
    expect(needsBackupReminder({ ...base, lastBackupAt: 500, holdingsChangedAt: 600 })).toBe(true);
    expect(needsBackupReminder({ ...base, lastBackupAt: 500, holdingsChangedAt: 600, snoozedUntil: 900 })).toBe(true);
  });
});
