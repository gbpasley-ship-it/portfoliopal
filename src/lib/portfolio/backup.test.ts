import { describe, expect, it } from "vitest";
import {
  backupFilename,
  holdingsToCsv,
  makeBackup,
  needsBackupReminder,
  parseBackup,
  restoreTrades,
  tradesToCsv,
} from "./backup";
import { computeLedger } from "./ledger";
import { parseHoldingsCsv, rowsToHoldings } from "./import";
import type { Holding, StockTrade } from "./types";

const T: StockTrade[] = [
  { id: "a", kind: "stock", symbol: "AAPL", side: "buy", shares: 10, price: 189.2, date: "2025-01-15" },
  { id: "b", kind: "stock", symbol: "BRK.B", side: "buy", shares: 2.5, price: 400, fees: 1, date: "2024-11-20", note: 'gift, "from mom"' },
  { id: "c", kind: "stock", symbol: "AAPL", side: "sell", shares: 4, price: 230, date: "2025-06-02" },
];
const NOW = new Date(2026, 9, 21, 9, 30);

describe("makeBackup / parseBackup (v2 trades)", () => {
  it("round-trips the ledger exactly", () => {
    const res = parseBackup(JSON.stringify(makeBackup(T, NOW)));
    expect(res).toEqual({ ok: true, exportedAt: NOW.toISOString(), trades: T, skipped: 0, fromVersion: 2 });
  });

  it("names files by date", () => {
    expect(backupFilename(NOW, "json")).toBe("perch-backup-2026-10-21.json");
    expect(backupFilename(NOW, "csv")).toBe("perch-holdings-2026-10-21.csv");
    expect(backupFilename(NOW, "trades")).toBe("perch-trades-2026-10-21.csv");
  });

  it("rejects things that aren't Perch backups", () => {
    expect(parseBackup("Symbol,Shares\nAAPL,1")).toMatchObject({ ok: false, error: expect.stringContaining("CSV") });
    expect(parseBackup(JSON.stringify({ app: "other", trades: T }))).toMatchObject({ ok: false });
    expect(parseBackup(JSON.stringify({ app: "perch", version: 99, trades: T }))).toMatchObject({
      ok: false,
      error: expect.stringContaining("newer version"),
    });
    expect(parseBackup(JSON.stringify({ app: "perch", version: 2, trades: [] }))).toMatchObject({ ok: false });
  });

  it("skips invalid or duplicate trades but keeps the good ones", () => {
    const res = parseBackup(
      JSON.stringify({
        app: "perch",
        version: 2,
        trades: [T[0], { ...T[0] }, { ...T[1], id: "x", side: "short" }, { ...T[1], id: "y", shares: -1 }, { ...T[1], id: "z", date: "Jan 1" }],
      }),
    );
    expect(res).toMatchObject({ ok: true, skipped: 4 });
    if (res.ok) expect(res.trades).toEqual([T[0]]);
  });
});

describe("restoring old v1 backups (holdings)", () => {
  const H: Holding[] = [
    { id: "h1", symbol: "aapl", shares: 10, entryPrice: 189.2, entryDate: "2025-01-15" },
    { id: "h2", symbol: "NVDA", shares: 5, entryPrice: 120, entryDate: "2025-02-01" },
  ];
  it("converts each lot to an opening buy that reproduces the same position", () => {
    const res = parseBackup(JSON.stringify({ app: "perch", version: 1, exportedAt: "2026-10-20T00:00:00Z", holdings: H }));
    expect(res).toMatchObject({ ok: true, fromVersion: 1, skipped: 0 });
    if (!res.ok) return;
    expect(res.trades[0]).toEqual({ id: "h1", kind: "stock", symbol: "AAPL", side: "buy", shares: 10, price: 189.2, date: "2025-01-15" });
    expect(computeLedger(res.trades).lots).toEqual(H.map((h) => ({ ...h, symbol: h.symbol.toUpperCase() })));
  });
  it("accepts a bare holdings array too", () => {
    expect(parseBackup(JSON.stringify(H))).toMatchObject({ ok: true, fromVersion: 1 });
  });
});

describe("restoreTrades", () => {
  const current: StockTrade[] = [{ ...T[0], shares: 1 }];
  it("replace swaps everything", () => {
    expect(restoreTrades(current, T, "replace")).toEqual(T);
  });
  it("merge adds only trades that aren't already here", () => {
    const merged = restoreTrades(current, T, "merge");
    expect(merged.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(merged[0].shares).toBe(1); // current kept
  });
});

describe("CSV exports", () => {
  it("positions CSV uses Perch's import columns and round-trips through Import", () => {
    const lots = computeLedger(T).lots;
    const csv = holdingsToCsv(lots);
    expect(csv.split("\n")[0]).toBe("Symbol,Shares,Cost Per Share,Purchase Date");
    const parsed = parseHoldingsCsv(csv, "2026-10-21");
    expect(rowsToHoldings(parsed.rows)).toEqual(lots.map(({ symbol, shares, entryPrice, entryDate }) => ({ symbol, shares, entryPrice, entryDate })));
  });

  it("trades CSV lists every trade oldest first and quotes when needed", () => {
    expect(tradesToCsv(T)).toBe(
      "Date,Action,Symbol,Shares,Price,Fees,Note\n" +
        '2024-11-20,Buy,BRK.B,2.5,400,1,"gift, ""from mom"""\n' +
        "2025-01-15,Buy,AAPL,10,189.2,0,\n" +
        "2025-06-02,Sell,AAPL,4,230,0,\n",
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
  });
});
