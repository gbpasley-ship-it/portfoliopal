"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { QuotesResponse } from "@/lib/api-types";
import {
  CSV_TEMPLATE,
  cleanSymbol,
  parseHoldingsCsv,
  parseNumber,
  rowProblems,
  rowsFromExtraction,
  rowsToHoldings,
  type ExtractedHoldings,
  type ImportResult,
  type ImportRow,
  type SkippedRow,
} from "@/lib/portfolio/import";
import type { Holding } from "@/lib/portfolio/types";
import { useStatus } from "@/hooks/useStatus";

type Tab = "csv" | "screenshot";
type Mode = "add" | "replace";

const MAX_SCREENSHOTS = 6;
/** Claude downsizes anything larger than this on its long edge anyway. */
const MAX_IMAGE_EDGE = 1568;
const MAX_CSV_BYTES = 2 * 1024 * 1024;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Editable review row: strings so half-typed numbers don't get clobbered. */
interface Draft {
  key: number;
  include: boolean;
  symbol: string;
  shares: string;
  cost: string;
  date: string;
  dateInferred: boolean;
  note?: string;
}

const numStr = (n: number) => (Number.isFinite(n) ? String(n) : "");

function toDrafts(rows: ImportRow[]): Draft[] {
  return rows.map((r, i) => ({
    key: i,
    include: true,
    symbol: r.symbol,
    shares: numStr(r.shares),
    cost: numStr(r.entryPrice),
    date: r.entryDate,
    dateInferred: r.dateInferred,
    note: r.note,
  }));
}

function draftToRow(d: Draft): ImportRow {
  return {
    symbol: cleanSymbol(d.symbol),
    shares: parseNumber(d.shares),
    entryPrice: parseNumber(d.cost),
    entryDate: d.date,
    dateInferred: false,
  };
}

interface Shot {
  id: number;
  name: string;
  dataUrl: string;
}

/** Downscale + re-encode in the browser so uploads stay small and fast. */
async function prepareImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("unreadable"));
      el.src = url;
    });
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#ffffff"; // flatten transparency for JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ImportHoldingsDialog({
  open,
  onClose,
  hasExisting,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  hasExisting: boolean;
  onImport: (rows: Omit<Holding, "id">[], mode: Mode) => void;
}) {
  const status = useStatus();
  const screenshotsEnabled = status?.assistantConfigured ?? true;

  const [tab, setTab] = useState<Tab>("csv");
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [skipped, setSkipped] = useState<SkippedRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [mode, setMode] = useState<Mode>("add");
  const [dragging, setDragging] = useState(false);
  const [filling, setFilling] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const shotId = useRef(0);

  const reset = useCallback(() => {
    setDrafts(null);
    setSkipped([]);
    setError(null);
    setBusy(false);
    setShots([]);
    setPasteOpen(false);
    setPasteText("");
    setMode("add");
    setDragging(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, busy]);

  const applyResult = (res: ImportResult) => {
    if (res.error) {
      setError(res.error);
      setSkipped(res.skipped);
      return;
    }
    setError(null);
    setSkipped(res.skipped);
    setDrafts(toDrafts(res.rows));
  };

  // ---- CSV --------------------------------------------------------------
  const readCsvFile = async (file: File) => {
    if (file.size > MAX_CSV_BYTES) return setError("That file is too large for a holdings list (max 2 MB).");
    if (!/\.(csv|txt|tsv)$/i.test(file.name) && !/csv|text/.test(file.type)) {
      return setError("Please choose a .csv file (or switch to the Screenshot tab for images).");
    }
    const text = await file.text();
    applyResult(parseHoldingsCsv(text, today()));
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "perch-holdings-template.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ---- Screenshots ------------------------------------------------------
  const addImages = useCallback(async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) {
      setError("Those aren't images. For a .csv file, use the CSV tab.");
      return;
    }
    setError(null);
    const prepared: Shot[] = [];
    for (const f of images) {
      try {
        prepared.push({ id: shotId.current++, name: f.name || "Pasted image", dataUrl: await prepareImage(f) });
      } catch {
        setError(`Couldn't open ${f.name || "that image"}.`);
      }
    }
    setShots((prev) => {
      const next = [...prev, ...prepared];
      if (next.length > MAX_SCREENSHOTS) setError(`Up to ${MAX_SCREENSHOTS} screenshots at a time — extras were left out.`);
      return next.slice(0, MAX_SCREENSHOTS);
    });
  }, []);

  // Paste a screenshot straight from the clipboard.
  useEffect(() => {
    if (!open || tab !== "screenshot" || drafts) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (files.length) {
        e.preventDefault();
        void addImages(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, tab, drafts, addImages]);

  const readScreenshots = async () => {
    if (shots.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/import/screenshot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ images: shots.map((s) => s.dataUrl) }),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<ExtractedHoldings> & { error?: string };
      if (!res.ok || json.error || !Array.isArray(json.positions)) {
        setError(json.error ?? "Couldn't read those screenshots. Please try again.");
        return;
      }
      applyResult(
        rowsFromExtraction(
          { positions: json.positions, skipped: json.skipped ?? [], not_holdings: json.not_holdings === true },
          today(),
        ),
      );
    } catch {
      setError("Network error — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  // ---- Drop zone --------------------------------------------------------
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    if (tab === "csv") void readCsvFile(files[0]);
    else void addImages(files);
  };

  // ---- Review -----------------------------------------------------------
  const included = useMemo(() => (drafts ?? []).filter((d) => d.include), [drafts]);
  const problemsByKey = useMemo(() => {
    const out = new Map<number, string[]>();
    for (const d of drafts ?? []) out.set(d.key, rowProblems(draftToRow(d)));
    return out;
  }, [drafts]);
  const blocking = included.filter((d) => (problemsByKey.get(d.key) ?? []).length > 0);
  const missingCost = included.filter((d) => (problemsByKey.get(d.key) ?? []).includes("cost"));

  const patch = (key: number, p: Partial<Draft>) =>
    setDrafts((prev) => prev && prev.map((d) => (d.key === key ? { ...d, ...p } : d)));

  const fillWithCurrentPrice = async () => {
    const syms = [...new Set(missingCost.map((d) => cleanSymbol(d.symbol)).filter(Boolean))];
    if (!syms.length) return;
    setFilling(true);
    try {
      const res = await fetch(`/api/quote?symbols=${encodeURIComponent(syms.join(","))}`);
      const json = (await res.json()) as QuotesResponse;
      setDrafts(
        (prev) =>
          prev &&
          prev.map((d) => {
            if (!d.include || parseNumber(d.cost) >= 0) return d;
            const price = json.quotes?.[cleanSymbol(d.symbol)]?.price;
            if (!(typeof price === "number" && Number.isFinite(price) && price > 0)) return d;
            return {
              ...d,
              cost: String(price),
              note: [d.note, "Cost set to today's price — your gain/loss will start at 0"].filter(Boolean).join(" · "),
            };
          }),
      );
    } catch {
      setError("Couldn't fetch current prices — enter the costs manually.");
    } finally {
      setFilling(false);
    }
  };

  const doImport = () => {
    const rows = rowsToHoldings(included.map(draftToRow));
    if (rows.length === 0 || blocking.length) return;
    onImport(rows, hasExisting ? mode : "add");
    onClose();
  };

  if (!open) return null;

  const tabBtn = (t: Tab, label: string) => (
    <button
      onClick={() => {
        setTab(t);
        setError(null);
      }}
      className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        tab === t
          ? "bg-[color:var(--color-elevated)] text-[color:var(--color-text)]"
          : "text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
      }`}
      aria-pressed={tab === t}
    >
      {label}
    </button>
  );

  const inputCls =
    "tnum w-full rounded-md border bg-[color:var(--color-bg)] px-2 py-1.5 text-sm text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]";
  const okBorder = "border-[color:var(--color-border)]";
  const badBorder = "border-[color:var(--color-down)]";

  return (
    <div
      className="fixed inset-0 z-50 grid grid-cols-1 place-items-center bg-black/60 p-4"
      onClick={() => !busy && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Import holdings"
    >
      <div
        // min-w-0: on a phone the panel must stay screen-width (the review table scrolls inside it)
        className="flex max-h-[90vh] w-full min-w-0 max-w-3xl flex-col rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[color:var(--color-border)] px-5 py-4">
          <h2 className="text-base font-semibold text-[color:var(--color-text)]">
            {drafts ? "Review before importing" : "Import holdings"}
          </h2>
          <button
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
            className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)] disabled:opacity-40"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {!drafts ? (
            <>
              <div className="flex gap-1 rounded-lg bg-[color:var(--color-bg)] p-1">
                {tabBtn("csv", "CSV file")}
                {tabBtn("screenshot", "Screenshot")}
              </div>

              {tab === "csv" ? (
                <div className="mt-4">
                  <DropZone
                    dragging={dragging}
                    setDragging={setDragging}
                    onDrop={onDrop}
                    onClick={() => fileRef.current?.click()}
                    title="Drop a CSV here, or click to choose"
                    hint="Works with Perch's template and positions exports from Fidelity, Schwab, Vanguard and most brokers."
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".csv,.tsv,.txt,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void readCsvFile(f);
                    }}
                  />
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                    <button onClick={downloadTemplate} className="font-medium text-[color:var(--color-brand-text)] hover:underline">
                      Download template
                    </button>
                    <button
                      onClick={() => setPasteOpen((v) => !v)}
                      className="text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
                    >
                      {pasteOpen ? "Hide paste box" : "Or paste rows from a spreadsheet"}
                    </button>
                  </div>
                  {pasteOpen && (
                    <div className="mt-3">
                      <textarea
                        value={pasteText}
                        onChange={(e) => setPasteText(e.target.value)}
                        rows={6}
                        placeholder={"Symbol,Shares,Cost Per Share,Purchase Date\nAAPL,25,189.20,2025-01-15"}
                        className="tnum w-full rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-3 py-2 font-mono text-xs text-[color:var(--color-text)] outline-none focus:border-[color:var(--color-brand)]"
                      />
                      <button
                        onClick={() => applyResult(parseHoldingsCsv(pasteText, today()))}
                        disabled={!pasteText.trim()}
                        className="mt-2 rounded-lg border border-[color:var(--color-border)] px-3 py-1.5 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)] disabled:opacity-40"
                      >
                        Read pasted rows
                      </button>
                    </div>
                  )}
                  <p className="mt-4 text-[11px] leading-relaxed text-[color:var(--color-faint)]">
                    Your file is read right here in your browser — it isn&apos;t uploaded anywhere. Needs a Symbol and a
                    Shares/Quantity column; cost and purchase date are optional and can be filled in on the next step.
                  </p>
                </div>
              ) : !screenshotsEnabled ? (
                <p className="mt-4 rounded-lg border border-[color:var(--color-border)] p-4 text-sm text-[color:var(--color-muted)]">
                  Screenshot import uses the AI assistant, which isn&apos;t turned on for this site yet. Use a CSV instead.
                </p>
              ) : (
                <div className="mt-4">
                  <DropZone
                    dragging={dragging}
                    setDragging={setDragging}
                    onDrop={onDrop}
                    onClick={() => fileRef.current?.click()}
                    title="Drop screenshots here, click to choose, or paste (Ctrl/⌘+V)"
                    hint={`Your broker's positions/holdings screen. Up to ${MAX_SCREENSHOTS} images — scroll and screenshot again for long lists.`}
                  />
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      e.target.value = "";
                      if (files.length) void addImages(files);
                    }}
                  />
                  {shots.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {shots.map((s) => (
                        <li key={s.id} className="relative">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={s.dataUrl}
                            alt={s.name}
                            className="h-20 w-20 rounded-md border border-[color:var(--color-border)] object-cover object-top"
                          />
                          <button
                            onClick={() => setShots((prev) => prev.filter((x) => x.id !== s.id))}
                            disabled={busy}
                            aria-label={`Remove ${s.name}`}
                            className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-[color:var(--color-elevated)] text-[10px] text-[color:var(--color-text)] ring-1 ring-[color:var(--color-border)]"
                          >
                            ✕
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button
                    onClick={readScreenshots}
                    disabled={busy || shots.length === 0}
                    className="mt-4 w-full rounded-lg bg-[color:var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90 disabled:opacity-40"
                  >
                    {busy
                      ? "Reading your positions… (usually under 15s)"
                      : shots.length > 1
                        ? `Read ${shots.length} screenshots`
                        : "Read screenshot"}
                  </button>
                  <p className="mt-3 text-[11px] leading-relaxed text-[color:var(--color-faint)]">
                    To read the image, it&apos;s sent through Perch&apos;s server to Claude (Anthropic&apos;s AI). It isn&apos;t
                    stored, and only the positions come back. Feel free to crop out account numbers first. You&apos;ll
                    review every number before anything is saved.
                  </p>
                </div>
              )}
            </>
          ) : (
            <ReviewTable
              drafts={drafts}
              problemsByKey={problemsByKey}
              patch={patch}
              inputCls={inputCls}
              okBorder={okBorder}
              badBorder={badBorder}
              setAll={(v) => setDrafts((prev) => prev && prev.map((d) => ({ ...d, include: v })))}
            />
          )}

          {error && (
            <p role="alert" className="mt-3 text-sm text-[color:var(--color-down)]">
              {error}
            </p>
          )}

          {skipped.length > 0 && (
            <details className="mt-4 text-xs text-[color:var(--color-muted)]">
              <summary className="cursor-pointer select-none">
                {skipped.length} row{skipped.length === 1 ? "" : "s"} skipped
              </summary>
              <ul className="mt-2 space-y-1">
                {skipped.map((s, i) => (
                  <li key={i}>
                    <span className="font-medium text-[color:var(--color-text)]">{s.label}</span> — {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        {drafts && (
          <div className="border-t border-[color:var(--color-border)] px-5 py-4">
            {missingCost.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-[color:var(--color-warn-soft)] px-3 py-2 text-xs text-[color:var(--color-text)]">
                <span>
                  {missingCost.length} row{missingCost.length === 1 ? " is" : "s are"} missing what you paid per share.
                  Enter it for accurate gains, or
                </span>
                <button
                  onClick={fillWithCurrentPrice}
                  disabled={filling}
                  className="font-semibold text-[color:var(--color-warn)] hover:underline disabled:opacity-50"
                >
                  {filling ? "fetching prices…" : "use today's price"}
                </button>
              </div>
            )}

            {hasExisting && (
              <fieldset className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[color:var(--color-text)]">
                <legend className="sr-only">Import mode</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" name="import-mode" checked={mode === "add"} onChange={() => setMode("add")} />
                  Add to my current holdings
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="import-mode"
                    checked={mode === "replace"}
                    onChange={() => setMode("replace")}
                  />
                  Replace my current holdings
                </label>
              </fieldset>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                onClick={reset}
                className="text-sm text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
              >
                ← Start over
              </button>
              <div className="flex items-center gap-3">
                {blocking.length > 0 && (
                  <span className="text-xs text-[color:var(--color-down)]">
                    Fix or uncheck {blocking.length} highlighted row{blocking.length === 1 ? "" : "s"}
                  </span>
                )}
                <button
                  onClick={doImport}
                  disabled={included.length === 0 || blocking.length > 0}
                  className="rounded-lg bg-[color:var(--color-brand)] px-4 py-2 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90 disabled:opacity-40"
                >
                  Import {included.length} holding{included.length === 1 ? "" : "s"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DropZone({
  dragging,
  setDragging,
  onDrop,
  onClick,
  title,
  hint,
}: {
  dragging: boolean;
  setDragging: (v: boolean) => void;
  onDrop: (e: React.DragEvent) => void;
  onClick: () => void;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`w-full rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
        dragging
          ? "border-[color:var(--color-brand)] bg-[color:var(--color-up-soft)]"
          : "border-[color:var(--color-border)] hover:border-[color:var(--color-muted)]"
      }`}
    >
      <p className="text-sm font-medium text-[color:var(--color-text)]">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs text-[color:var(--color-muted)]">{hint}</p>
    </button>
  );
}

function ReviewTable({
  drafts,
  problemsByKey,
  patch,
  inputCls,
  okBorder,
  badBorder,
  setAll,
}: {
  drafts: Draft[];
  problemsByKey: Map<number, string[]>;
  patch: (key: number, p: Partial<Draft>) => void;
  inputCls: string;
  okBorder: string;
  badBorder: string;
  setAll: (v: boolean) => void;
}) {
  const allOn = drafts.every((d) => d.include);
  const anyDateInferred = drafts.some((d) => d.dateInferred);
  return (
    <>
      <p className="text-sm text-[color:var(--color-muted)]">
        Found {drafts.length} position{drafts.length === 1 ? "" : "s"}. Check the numbers — edit anything that&apos;s off,
        and uncheck rows you don&apos;t want.
        {anyDateInferred && " Rows without a purchase date are set to today; change them if you know it."}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-xs text-[color:var(--color-faint)]">
              <th className="w-8 pb-2 font-medium">
                <input
                  type="checkbox"
                  checked={allOn}
                  onChange={(e) => setAll(e.target.checked)}
                  aria-label="Select all rows"
                />
              </th>
              <th className="pb-2 pr-2 font-medium">Ticker</th>
              <th className="pb-2 pr-2 font-medium">Shares</th>
              <th className="pb-2 pr-2 font-medium">Cost / share</th>
              <th className="pb-2 font-medium">Purchase date</th>
            </tr>
          </thead>
          <tbody>
            {drafts.map((d) => {
              const problems = d.include ? (problemsByKey.get(d.key) ?? []) : [];
              const bad = (f: string) => (problems.includes(f) ? badBorder : okBorder);
              return (
                <tr key={d.key} className={`align-top ${d.include ? "" : "opacity-40"}`}>
                  <td className="py-1.5">
                    <input
                      type="checkbox"
                      checked={d.include}
                      onChange={(e) => patch(d.key, { include: e.target.checked })}
                      aria-label={`Include ${d.symbol || "row"}`}
                      className="mt-2"
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input
                      value={d.symbol}
                      onChange={(e) => patch(d.key, { symbol: e.target.value.toUpperCase() })}
                      aria-label="Ticker"
                      placeholder="TICKER"
                      className={`${inputCls} ${bad("ticker")} w-24 font-semibold`}
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input
                      value={d.shares}
                      onChange={(e) => patch(d.key, { shares: e.target.value })}
                      inputMode="decimal"
                      aria-label={`Shares of ${d.symbol}`}
                      placeholder="Shares"
                      className={`${inputCls} ${bad("shares")}`}
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input
                      value={d.cost}
                      onChange={(e) => patch(d.key, { cost: e.target.value })}
                      inputMode="decimal"
                      aria-label={`Cost per share of ${d.symbol}`}
                      placeholder="What you paid"
                      className={`${inputCls} ${bad("cost")}`}
                    />
                  </td>
                  <td className="py-1.5">
                    <input
                      type="date"
                      value={d.date}
                      max={today()}
                      onChange={(e) => patch(d.key, { date: e.target.value })}
                      aria-label={`Purchase date of ${d.symbol}`}
                      className={`${inputCls} ${bad("date")}`}
                    />
                    {d.note && <p className="mt-1 text-[11px] leading-snug text-[color:var(--color-faint)]">{d.note}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
