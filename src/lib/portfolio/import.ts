/**
 * Bulk import: turns a brokerage CSV export (or what Claude read off a
 * screenshot) into reviewable holding rows. Pure — no IO, no globals — so it
 * runs in the browser (the CSV never leaves the device) and is unit-tested.
 *
 * Nothing here is final: every row lands in a preview the user edits and
 * confirms. Missing numbers stay NaN ("needs input"), never a guessed 0.
 */
import type { Holding } from "./types";
import { CASH_PRICE, KIND_NOTE, ambiguityNote, instrumentKind, normalizeSymbol } from "../market/instruments";

export type ImportSource = "csv" | "screenshot";

/** One candidate holding, shown in the review table before import. */
export interface ImportRow {
  symbol: string;
  /** NaN when the source didn't include it — the user must fill it in */
  shares: number;
  /** cost per share; NaN when unknown */
  entryPrice: number;
  /** ISO date. Today's date when the source had none (see dateInferred) */
  entryDate: string;
  dateInferred: boolean;
  /** Plain-English note on anything derived or worth double-checking */
  note?: string;
}

/** A source row we deliberately left out, with the reason shown to the user. */
export interface SkippedRow {
  label: string;
  reason: string;
}

export interface ImportResult {
  rows: ImportRow[];
  skipped: SkippedRow[];
  /** Set when the input couldn't be understood at all */
  error?: string;
}

/** Downloadable starter file. Column names match what the parser looks for. */
export const CSV_TEMPLATE =
  "Symbol,Shares,Cost Per Share,Purchase Date\n" +
  "AAPL,25,189.20,2025-01-15\n" +
  "NVDA,60,118.40,2025-02-03\n" +
  "VOO,10.5,480.00,\n";

// ---------------------------------------------------------------------------
// Low-level parsing helpers
// ---------------------------------------------------------------------------

/**
 * RFC-4180-style CSV tokenizer: quoted fields, "" escapes, newlines inside
 * quotes, CRLF, and a leading BOM. Delimiter is auto-detected (comma,
 * semicolon or tab) from the first few lines.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const delim = detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((f) => f.trim()));
}

function detectDelimiter(text: string): string {
  const sample = text.split(/\r?\n/).slice(0, 25).join("\n");
  const count = (ch: string) => sample.split(ch).length - 1;
  const candidates: [string, number][] = [
    [",", count(",")],
    ["\t", count("\t")],
    [";", count(";")],
  ];
  candidates.sort((a, b) => b[1] - a[1]);
  return candidates[0][1] > 0 ? candidates[0][0] : ",";
}

/**
 * Parses brokerage-formatted numbers: "$1,234.50", "1 234,5" is NOT supported
 * (ambiguous), "(12.30)" → -12.3, "--"/"n/a"/"" → NaN.
 */
export function parseNumber(raw: string | undefined | null): number {
  if (raw == null) return NaN;
  let s = String(raw).trim();
  if (!s || /^(-+|n\/?a|none|null)$/i.test(s)) return NaN;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$€£\s,]/g, "").replace(/%$/, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (!/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return NaN;
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  return negative ? -n : n;
}

/** Accepts YYYY-MM-DD, MM/DD/YYYY, M/D/YY (US order) → ISO date, or null. */
export function parseDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (match) {
    y = +match[1];
    m = +match[2];
    d = +match[3];
  } else {
    match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
    if (!match) return null;
    m = +match[1];
    d = +match[2];
    y = +match[3];
    if (y < 100) y += y >= 70 ? 1900 : 2000;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null; // e.g. Feb 30
  return date.toISOString().slice(0, 10);
}

const TICKER_RE = /^[A-Z][A-Z0-9]{0,5}(\.[A-Z]{1,2})?$/;

/** Cleans a raw symbol cell. "brk/b" → "BRK.B", "SPAXX**" → "SPAXX" (see normalizeSymbol). */
export function cleanSymbol(raw: string): string {
  return normalizeSymbol(raw);
}

export function isValidTicker(symbol: string): boolean {
  return TICKER_RE.test(symbol);
}

/** A cash / money-market line: a sweep fund ticker, a broker's "Cash" row, or "SPAXX**". */
function isCashRow(rawSymbol: string, description: string): boolean {
  const raw = rawSymbol.trim();
  return (
    /\*\*$/.test(raw) ||
    /money market|cash & cash|^cash$/i.test(description) ||
    /^cash\b/i.test(raw) ||
    instrumentKind(cleanSymbol(raw)) === "cash"
  );
}

/** Why a symbol can't be imported, or null if Perch can hold it. */
function rejectReason(rawSymbol: string): string | null {
  const raw = rawSymbol.trim();
  const upper = raw.toUpperCase();
  if (/total/i.test(raw)) return "Totals row";
  if (/^pending/i.test(raw)) return "Pending activity";
  if (/^-/.test(raw) || /\s\d{1,2}\/\d{1,2}\/\d{2,4}\s/.test(` ${raw} `) || /\d{6}[CP]\d/.test(upper)) {
    return "Option contract — add options manually (not supported yet)";
  }
  if (/^\d/.test(upper)) return "Looks like a bond/CUSIP, not a stock ticker";
  if (instrumentKind(cleanSymbol(raw)) === "crypto") return "Crypto — Perch can't price crypto yet";
  if (!isValidTicker(cleanSymbol(raw))) return "Not a recognizable stock/ETF ticker";
  return null;
}

/**
 * Cash and money-market lines become holdings worth $1.00 a share, so they
 * count toward your total. Brokers often give only a dollar value for them
 * (Fidelity's "SPAXX**", Schwab's "Cash & Cash Investments") — then shares =
 * dollars. A named sweep fund keeps its ticker; anything else is "CASH".
 */
function cashRow(p: RawPosition, today: string): ImportRow {
  const ticker = cleanSymbol(p.symbol);
  const symbol = isValidTicker(ticker) && instrumentKind(ticker) === "cash" ? ticker : "CASH";
  const shares =
    Number.isFinite(p.shares) && p.shares > 0
      ? p.shares
      : p.marketValue !== undefined && Number.isFinite(p.marketValue) && p.marketValue > 0
        ? round(p.marketValue, 2)
        : NaN;
  return {
    symbol,
    shares,
    entryPrice: CASH_PRICE,
    entryDate: today,
    dateInferred: true,
    note: KIND_NOTE.cash ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Row building (shared by CSV + screenshot)
// ---------------------------------------------------------------------------

interface RawPosition {
  symbol: string;
  description?: string;
  shares: number;
  perShareCost?: number;
  totalCost?: number;
  marketValue?: number;
  totalGain?: number;
  /** column the per-share cost came from, when it might be the *current* price */
  costFromGenericPrice?: boolean;
  date?: string | null;
  extraNote?: string;
}

function buildRow(p: RawPosition, today: string): { row?: ImportRow; skip?: SkippedRow } {
  const label = p.symbol.trim() || p.description?.trim() || "(blank)";
  if (/total/i.test(p.symbol) || /^pending/i.test(p.symbol.trim())) {
    return { skip: { label, reason: rejectReason(p.symbol)! } };
  }
  if (isCashRow(p.symbol, p.description ?? "")) {
    const row = cashRow(p, today);
    return Number.isFinite(row.shares) ? { row } : { skip: { label, reason: "Cash balance with no amount" } };
  }
  const reason = rejectReason(p.symbol);
  if (reason) return { skip: { label, reason } };

  const symbol = cleanSymbol(p.symbol);
  if (Number.isFinite(p.shares) && p.shares <= 0) {
    return {
      skip: {
        label: symbol,
        reason: p.shares < 0 ? "Short position — not supported yet" : "Zero shares",
      },
    };
  }

  const notes: string[] = [];
  const shares = Number.isFinite(p.shares) ? p.shares : NaN;
  let entryPrice = NaN;

  if (p.perShareCost !== undefined && Number.isFinite(p.perShareCost) && p.perShareCost >= 0) {
    entryPrice = p.perShareCost;
    if (p.costFromGenericPrice) notes.push("Cost read from a “Price” column — check it's what you paid");
  } else if (p.totalCost !== undefined && Number.isFinite(p.totalCost) && p.totalCost >= 0 && shares > 0) {
    entryPrice = p.totalCost / shares;
    notes.push("Cost per share = total cost ÷ shares");
  } else if (
    p.marketValue !== undefined &&
    p.totalGain !== undefined &&
    Number.isFinite(p.marketValue) &&
    Number.isFinite(p.totalGain) &&
    shares > 0 &&
    p.marketValue - p.totalGain >= 0
  ) {
    entryPrice = (p.marketValue - p.totalGain) / shares;
    notes.push("Cost per share = (value − total gain) ÷ shares");
  }

  if (Number.isFinite(entryPrice)) entryPrice = round(entryPrice, 4);
  if (p.extraNote) notes.push(p.extraNote);
  // How (or whether) Perch can price it: mutual fund, non-US listing, look-alike ETF.
  const kindNote = KIND_NOTE[instrumentKind(symbol)];
  if (kindNote) notes.push(kindNote);
  const lookAlike = ambiguityNote(symbol);
  if (lookAlike) notes.push(lookAlike);

  const parsedDate = p.date ? parseDate(p.date) : null;
  return {
    row: {
      symbol,
      shares,
      entryPrice,
      entryDate: parsedDate ?? today,
      dateInferred: parsedDate === null,
      note: notes.length ? notes.join(" · ") : undefined,
    },
  };
}

function round(n: number, places: number): number {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function normHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type Field = "symbol" | "shares" | "perShare" | "genericPrice" | "total" | "date" | "description" | "value" | "gain";

/** Header → field. Order matters: specific matches before generic ones. */
function classifyHeader(h: string): Field | null {
  if (!h) return null;
  if (/^(symbol|ticker|sym|ticker symbol|stock symbol|security symbol)\b/.test(h)) return "symbol";
  if (/(average|avg|unit) (cost|price)|cost (per|share)|per share|purchase price|entry price|price paid|buy price|cost basis per/.test(h)) {
    return "perShare";
  }
  if (/^(cost basis( total)?|total cost( basis)?|book value|cost basis total|total cost basis)$/.test(h)) return "total";
  if (/^(qty|quantity|shares|units|share count|shares owned|number of shares|qty quantity|quantity held|position)$/.test(h)) {
    return "shares";
  }
  if (/(date acquired|acquired|acquisition date|purchase date|open date|trade date|buy date|entry date|^date$)/.test(h)) {
    return "date";
  }
  if (/^(description|name|security description|investment name|security name|company|security)$/.test(h)) {
    return "description";
  }
  if (/^(current value|market value|mkt val|mkt val market value|value|total value)$/.test(h)) return "value";
  if (/^(total gain loss dollar|total gain loss|gain loss|unrealized gain loss|gain loss dollar|gain loss \$)$/.test(h)) {
    return "gain";
  }
  if (/^(price|cost)$/.test(h)) return "genericPrice";
  return null;
}

function mapHeaders(cells: string[]): Partial<Record<Field, number>> {
  const map: Partial<Record<Field, number>> = {};
  cells.forEach((cell, i) => {
    const field = classifyHeader(normHeader(cell));
    if (field && map[field] === undefined) map[field] = i;
  });
  return map;
}

/**
 * Parses a holdings CSV — Perch's template or a broker's positions export
 * (Fidelity, Schwab, Vanguard, E*TRADE-style headers). Preamble lines before
 * the header row and footer disclaimers are ignored.
 */
export function parseHoldingsCsv(text: string, today: string): ImportResult {
  const table = parseCsv(text).filter((r) => r.some((c) => c !== ""));
  if (table.length === 0) return { rows: [], skipped: [], error: "That file is empty." };

  let headerIdx = -1;
  let map: Partial<Record<Field, number>> = {};
  for (let i = 0; i < Math.min(table.length, 30); i++) {
    const m = mapHeaders(table[i]);
    if (m.symbol !== undefined && m.shares !== undefined) {
      headerIdx = i;
      map = m;
      break;
    }
  }
  if (headerIdx === -1) {
    return {
      rows: [],
      skipped: [],
      error:
        "Couldn't find a header row with a Symbol and a Shares/Quantity column. Download the template to see the expected format.",
    };
  }

  const cell = (r: string[], f: Field) => (map[f] !== undefined ? (r[map[f]!] ?? "") : "");
  const rows: ImportRow[] = [];
  const skipped: SkippedRow[] = [];

  for (const r of table.slice(headerIdx + 1)) {
    const rawSymbol = cell(r, "symbol");
    // Footer disclaimers / section breaks have no symbol and few columns.
    if (!rawSymbol) continue;
    // Repeated header row (some exports repeat per account).
    if (classifyHeader(normHeader(rawSymbol)) === "symbol") continue;

    const perShare = parseNumber(cell(r, "perShare"));
    const generic = parseNumber(cell(r, "genericPrice"));
    const total = parseNumber(cell(r, "total"));
    const usePerShare = Number.isFinite(perShare);
    // A bare "Price" column only stands in for cost when the file has no real
    // cost column at all — otherwise it's the current price (e.g. Schwab), and
    // a blank cost cell must stay "needs input".
    const useGeneric =
      map.perShare === undefined && map.total === undefined && Number.isFinite(generic);

    const { row, skip } = buildRow(
      {
        symbol: rawSymbol,
        description: cell(r, "description"),
        shares: parseNumber(cell(r, "shares")),
        perShareCost: usePerShare ? perShare : useGeneric ? generic : undefined,
        costFromGenericPrice: useGeneric,
        totalCost: total,
        marketValue: parseNumber(cell(r, "value")),
        totalGain: parseNumber(cell(r, "gain")),
        date: cell(r, "date"),
      },
      today,
    );
    if (row) rows.push(row);
    if (skip) skipped.push(skip);
  }

  if (rows.length === 0 && skipped.length === 0) {
    return { rows, skipped, error: "No positions found under the header row." };
  }
  return { rows, skipped };
}

// ---------------------------------------------------------------------------
// Screenshot (what the model extracted → rows)
// ---------------------------------------------------------------------------

/** Shape the screenshot endpoint returns per position (numbers null if not visible). */
export interface ExtractedPosition {
  symbol: string;
  name: string | null;
  shares: number | null;
  avg_cost: number | null;
  total_cost: number | null;
  market_value: number | null;
  total_gain: number | null;
  /** true when the ticker was inferred from a company name, not read directly */
  ticker_inferred: boolean;
}

export interface ExtractedHoldings {
  positions: ExtractedPosition[];
  skipped: { label: string; reason: string }[];
  /** true when the image(s) don't look like a holdings/positions screen */
  not_holdings: boolean;
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export function rowsFromExtraction(data: ExtractedHoldings, today: string): ImportResult {
  const rows: ImportRow[] = [];
  const skipped: SkippedRow[] = data.skipped.map((s) => ({ label: s.label, reason: s.reason }));

  for (const p of data.positions) {
    const { row, skip } = buildRow(
      {
        symbol: p.symbol ?? "",
        description: p.name ?? "",
        shares: num(p.shares) ?? NaN,
        perShareCost: num(p.avg_cost),
        totalCost: num(p.total_cost),
        marketValue: num(p.market_value),
        totalGain: num(p.total_gain),
        date: null,
        extraNote: p.ticker_inferred && p.name ? `Ticker guessed from “${p.name}” — double-check` : undefined,
      },
      today,
    );
    if (row) rows.push(row);
    if (skip) skipped.push(skip);
  }

  if (rows.length === 0) {
    return {
      rows,
      skipped,
      error: data.not_holdings
        ? "That doesn't look like a holdings or positions screen. Try a screenshot of your positions list."
        : "Couldn't read any stock positions from that screenshot.",
    };
  }
  return { rows, skipped };
}

// ---------------------------------------------------------------------------
// Final validation + merge
// ---------------------------------------------------------------------------

/** What still has to be filled in before a row can be imported (empty = ready). */
export function rowProblems(row: ImportRow): string[] {
  const out: string[] = [];
  if (!isValidTicker(row.symbol)) out.push("ticker");
  if (!(Number.isFinite(row.shares) && row.shares > 0)) out.push("shares");
  if (!(Number.isFinite(row.entryPrice) && row.entryPrice >= 0)) out.push("cost");
  if (!parseDate(row.entryDate)) out.push("date");
  return out;
}

export function rowsToHoldings(rows: ImportRow[]): Omit<Holding, "id">[] {
  return rows
    .filter((r) => rowProblems(r).length === 0)
    .map((r) => ({
      symbol: r.symbol,
      shares: r.shares,
      entryPrice: r.entryPrice,
      entryDate: r.entryDate,
    }));
}
