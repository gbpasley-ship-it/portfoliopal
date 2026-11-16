"use client";

import { useEffect, useRef, useState } from "react";
import type { Holding, Trade } from "@/lib/portfolio/types";
import {
  backupFilename,
  holdingsToCsv,
  makeBackup,
  parseBackup,
  restoreTrades,
  tradesToCsv,
  type ParsedBackup,
} from "@/lib/portfolio/backup";
import { loadBackupMeta, markBackedUp } from "@/lib/portfolio/storage";
import { tradeSymbol } from "@/lib/portfolio/ledger";
import { formatRelativeTime } from "@/lib/format";

function download(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Backup & restore. Holdings exist only in this browser, so this is how users
 * protect them, move to another browser/device, or keep a spreadsheet copy.
 * Everything happens locally — files are created and read in the browser.
 */
export function BackupDialog({
  trades,
  holdings,
  onRestore,
  onClose,
}: {
  trades: Trade[];
  /** open positions (for the positions CSV) */
  holdings: Holding[];
  onRestore: (next: Trade[]) => void;
  onClose: () => void;
}) {
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => loadBackupMeta().lastBackupAt);
  const [pending, setPending] = useState<(ParsedBackup & { ok: true }) | null>(null);
  const [mode, setMode] = useState<"replace" | "merge">("replace");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const downloadJson = () => {
    const now = new Date();
    download(JSON.stringify(makeBackup(trades, now), null, 2), backupFilename(now, "json"), "application/json");
    markBackedUp(now.getTime());
    setLastBackupAt(now.getTime());
    setDone("Backup downloaded. Keep it somewhere safe (e.g. cloud drive or email it to yourself).");
  };

  const downloadCsv = () => {
    download(holdingsToCsv(holdings), backupFilename(new Date(), "csv"), "text/csv");
    setDone("Positions CSV downloaded — opens in Excel or Google Sheets, and can be re-imported with Import → CSV.");
  };

  const downloadTradesCsv = () => {
    download(tradesToCsv(trades), backupFilename(new Date(), "trades"), "text/csv");
    setDone("Trades CSV downloaded — every buy and sell, oldest first.");
  };

  const readFile = async (file: File) => {
    setError(null);
    setDone(null);
    setPending(null);
    if (file.size > 5 * 1024 * 1024) return setError("That file is too large to be a Perch backup.");
    const res = parseBackup(await file.text());
    if (!res.ok) return setError(res.error);
    setPending(res);
    setMode("replace");
  };

  const restore = () => {
    if (!pending) return;
    const next = restoreTrades(trades, pending.trades, mode);
    onRestore(next);
    // After a full replace, the holdings ARE the backup file — don't nag.
    if (mode === "replace") {
      const at = Date.now();
      markBackedUp(at);
      setLastBackupAt(at);
    }
    // Restoring into an empty portfolio swaps the page to the portfolio view —
    // seeing your holdings come back is the confirmation, so just close.
    if (trades.length === 0) return onClose();
    const added = next.length - (mode === "merge" ? trades.length : 0);
    setDone(
      mode === "replace"
        ? `Restored ${next.length} trade${next.length === 1 ? "" : "s"} from the backup.`
        : `Added ${added} trade${added === 1 ? "" : "s"} from the backup (${pending.trades.length - added} already here).`,
    );
    setPending(null);
  };

  const btn =
    "rounded-lg border border-[color:var(--color-border)] px-3 py-2 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)] disabled:opacity-40";
  const primary =
    "rounded-lg bg-[color:var(--color-brand)] px-4 py-2 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90 disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Backup and restore">
      <div
        className="w-full max-w-md rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5 shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[color:var(--color-text)]">Backup &amp; restore</h2>
          <button onClick={onClose} aria-label="Close" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
            ✕
          </button>
        </div>
        <p className="text-xs leading-relaxed text-[color:var(--color-muted)]">
          Your holdings are stored in this browser. Unless you&apos;re signed in (which also saves them to your account),
          clearing browser data or switching devices would lose them — a backup file is your copy. Files are created and
          read right here; nothing is uploaded.
        </p>

        <section className="mt-4">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-[color:var(--color-text)]">Back up</h3>
            <span className="text-[11px] text-[color:var(--color-faint)]">
              Last backup: {lastBackupAt ? formatRelativeTime(lastBackupAt) : "never"}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button onClick={downloadJson} disabled={trades.length === 0} className={primary}>
              Download backup
            </button>
            <button onClick={downloadCsv} disabled={holdings.length === 0} className={btn}>
              Positions CSV
            </button>
            <button onClick={downloadTradesCsv} disabled={trades.length === 0} className={btn}>
              Trades CSV
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-[color:var(--color-faint)]">
            {trades.length} trade{trades.length === 1 ? "" : "s"} · {holdings.length} open lot{holdings.length === 1 ? "" : "s"} ·
            Backup (.json) restores exactly here or on another device · CSVs are for spreadsheets.
          </p>
        </section>

        <section className="mt-5 border-t border-[color:var(--color-border)] pt-4">
          <h3 className="text-sm font-semibold text-[color:var(--color-text)]">Restore from a backup</h3>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void readFile(f);
            }}
          />
          {!pending ? (
            <button onClick={() => fileRef.current?.click()} className={`${btn} mt-2`}>
              Choose backup file…
            </button>
          ) : (
            <div className="mt-2 rounded-lg border border-[color:var(--color-border)] p-3">
              <p className="text-sm text-[color:var(--color-text)]">
                {pending.trades.length} trade{pending.trades.length === 1 ? "" : "s"}
                {pending.fromVersion === 1 ? " (older backup — positions become opening buys)" : ""}
                {pending.exportedAt ? ` · backed up ${new Date(pending.exportedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}
              </p>
              <p className="tnum mt-0.5 text-[11px] text-[color:var(--color-faint)]">
                {[...new Set(pending.trades.map(tradeSymbol))].slice(0, 10).join(", ")}
                {pending.skipped ? ` · ${pending.skipped} unreadable entr${pending.skipped === 1 ? "y" : "ies"} skipped` : ""}
              </p>
              {trades.length > 0 && (
                <fieldset className="mt-2 space-y-1 text-sm text-[color:var(--color-text)]">
                  <legend className="sr-only">Restore mode</legend>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="restore-mode" checked={mode === "replace"} onChange={() => setMode("replace")} />
                    Replace my current {trades.length} trade{trades.length === 1 ? "" : "s"}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="restore-mode" checked={mode === "merge"} onChange={() => setMode("merge")} />
                    Add to my current trades
                  </label>
                </fieldset>
              )}
              <div className="mt-3 flex gap-2">
                <button onClick={restore} className={primary}>
                  Restore
                </button>
                <button onClick={() => setPending(null)} className={btn}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>

        {error && (
          <p role="alert" className="mt-3 text-sm text-[color:var(--color-down)]">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="mt-3 text-sm text-[color:var(--color-up)]">
            {done}
          </p>
        )}
      </div>
    </div>
  );
}
