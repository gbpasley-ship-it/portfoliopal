"use client";

import type { Holding } from "./types";
import type { VisitSnapshot } from "./since-last";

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

function isValidHolding(value: unknown): value is Holding {
  if (!value || typeof value !== "object") return false;
  const h = value as Record<string, unknown>;
  return (
    typeof h.id === "string" &&
    typeof h.symbol === "string" &&
    typeof h.shares === "number" &&
    Number.isFinite(h.shares) &&
    typeof h.entryPrice === "number" &&
    Number.isFinite(h.entryPrice) &&
    typeof h.entryDate === "string"
  );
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
