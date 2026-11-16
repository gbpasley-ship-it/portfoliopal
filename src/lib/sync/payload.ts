/**
 * Cloud sync payload: what a signed-in user's account stores — the trade
 * ledger (source of truth) plus user-entered option marks. Pure and tested;
 * used by both the browser (to build/hash it) and the API (to validate it).
 */
import { cleanTrade, isValidTrade } from "../portfolio/backup";
import type { Trade } from "../portfolio/types";

export interface CloudMark {
  /** per-share price */
  price: number;
  /** ms epoch when entered */
  at: number;
}

export interface CloudPortfolio {
  trades: Trade[];
  optionMarks: Record<string, CloudMark>;
}

/** Hard caps so one account can't store an unbounded blob. */
export const MAX_TRADES = 20_000;
export const MAX_MARKS = 5_000;
export const MAX_BODY_BYTES = 2_000_000;

export function emptyPortfolio(): CloudPortfolio {
  return { trades: [], optionMarks: {} };
}

export function isEmptyPortfolio(p: CloudPortfolio): boolean {
  return p.trades.length === 0 && Object.keys(p.optionMarks).length === 0;
}

function cleanMarks(raw: unknown): Record<string, CloudMark> | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, CloudMark> = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_MARKS) return null;
  for (const [k, v] of entries) {
    if (typeof k !== "string" || k.length > 200 || !v || typeof v !== "object") return null;
    const m = v as Record<string, unknown>;
    if (typeof m.price !== "number" || !Number.isFinite(m.price) || m.price < 0) return null;
    if (typeof m.at !== "number" || !Number.isFinite(m.at)) return null;
    out[k] = { price: m.price, at: m.at };
  }
  return out;
}

/**
 * Validate an untrusted payload. Returns null if ANY part is malformed —
 * we never silently drop a user's trades on the way into their account.
 */
export function parseCloudPortfolio(raw: unknown): CloudPortfolio | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.trades) || r.trades.length > MAX_TRADES) return null;
  if (!r.trades.every(isValidTrade)) return null;
  const marks = cleanMarks(r.optionMarks);
  if (!marks) return null;
  return { trades: (r.trades as Trade[]).map(cleanTrade), optionMarks: marks };
}

/** Stable content hash (FNV-1a, 32-bit) — "is this the same portfolio?" */
export function portfolioHash(p: CloudPortfolio): string {
  const marks = Object.keys(p.optionMarks)
    .sort()
    .map((k) => [k, p.optionMarks[k].price, p.optionMarks[k].at]);
  const text = JSON.stringify([p.trades, marks]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + ":" + text.length.toString(36);
}

/** One-line description for the conflict dialog: "12 trades · 3 symbols". */
export function describePortfolio(p: CloudPortfolio): string {
  const symbols = new Set(p.trades.map((t) => (t.kind === "stock" ? t.symbol : t.underlying).toUpperCase()));
  const n = p.trades.length;
  return `${n} trade${n === 1 ? "" : "s"} · ${symbols.size} symbol${symbols.size === 1 ? "" : "s"}`;
}
