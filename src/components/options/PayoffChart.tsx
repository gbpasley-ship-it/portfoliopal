"use client";

import { useEffect, useMemo, useState } from "react";
import {
  breakeven,
  contractLabel,
  maxProfitLoss,
  payoffAtExpiry,
  type OptionPosition,
} from "@/lib/portfolio/options";
import { formatCurrency } from "@/lib/format";

const W = 600;
const H = 240;
const PAD = 18;

/** P&L at expiration across underlying prices, for one option position. */
export function PayoffDialog({ position, underlyingPrice, onClose }: { position: OptionPosition; underlyingPrice: number; onClose: () => void }) {
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const be = breakeven(position);
  const { maxProfit, maxLoss } = maxProfitLoss(position);

  const geom = useMemo(() => {
    // Price range: wide enough to show the strike, breakeven and today's price.
    const anchors = [position.strike, be, Number.isFinite(underlyingPrice) ? underlyingPrice : position.strike];
    const lo = Math.max(0, Math.min(...anchors) * 0.7);
    const hi = Math.max(...anchors) * 1.3;
    const N = 120;
    const pts = Array.from({ length: N + 1 }, (_, i) => {
      const s = lo + ((hi - lo) * i) / N;
      return { s, pl: payoffAtExpiry(position, s) };
    });
    const ys = pts.map((p) => p.pl);
    const ymin = Math.min(...ys, 0);
    const ymax = Math.max(...ys, 0);
    const span = ymax - ymin || 1;
    const x = (s: number) => ((s - lo) / (hi - lo)) * W;
    const y = (v: number) => PAD + (1 - (v - ymin) / span) * (H - 2 * PAD);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.s).toFixed(1)},${y(p.pl).toFixed(1)}`).join(" ");
    return { pts, x, y, line, lo, hi };
  }, [position, be, underlyingPrice]);

  const shown = hover !== null ? geom.pts[hover] : null;
  const fmtMax = (v: number) => (v === Infinity ? "Unlimited" : formatCurrency(v));

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label="Payoff at expiration">
      <div
        className="w-full max-w-xl rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5 shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[color:var(--color-text)]">Payoff at expiration</h2>
            <p className="text-xs text-[color:var(--color-muted)]">
              {position.side === "short" ? "Short" : "Long"} {position.contracts} × {contractLabel(position)}
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
            ✕
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ["Breakeven", formatCurrency(be)],
            ["Max profit", fmtMax(maxProfit)],
            ["Max loss", fmtMax(maxLoss)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-[color:var(--color-border)] bg-[color:var(--color-bg)] px-2 py-1.5">
              <p className="text-[10px] text-[color:var(--color-faint)]">{k}</p>
              <p className="tnum text-sm font-semibold text-[color:var(--color-text)]">{v}</p>
            </div>
          ))}
        </div>

        <p className="mt-3 h-4 text-xs text-[color:var(--color-muted)]">
          {shown ? (
            <>
              If {position.underlying} ends at <span className="tnum font-semibold">{formatCurrency(shown.s)}</span>:{" "}
              <span className={`tnum font-semibold ${shown.pl >= 0 ? "text-[color:var(--color-up)]" : "text-[color:var(--color-down)]"}`}>
                {shown.pl >= 0 ? "+" : "−"}
                {formatCurrency(Math.abs(shown.pl))}
              </span>
            </>
          ) : (
            "Hover the chart to see P&L at any price."
          )}
        </p>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="mt-1 h-60 w-full touch-none"
          preserveAspectRatio="none"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setHover(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (geom.pts.length - 1)));
          }}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={`Payoff at expiration. Breakeven ${formatCurrency(be)}. Max profit ${fmtMax(maxProfit)}, max loss ${fmtMax(maxLoss)}.`}
        >
          <line x1="0" x2={W} y1={geom.y(0)} y2={geom.y(0)} stroke="var(--color-border)" vectorEffect="non-scaling-stroke" />
          <line x1={geom.x(be)} x2={geom.x(be)} y1="0" y2={H} stroke="var(--color-faint)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          {Number.isFinite(underlyingPrice) && (
            <line x1={geom.x(underlyingPrice)} x2={geom.x(underlyingPrice)} y1="0" y2={H} stroke="var(--color-warn)" vectorEffect="non-scaling-stroke" />
          )}
          <path d={geom.line} fill="none" stroke="var(--color-brand-text)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {shown && (
            <circle cx={geom.x(shown.s)} cy={geom.y(shown.pl)} r="4" fill="var(--color-text)" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <div className="tnum flex justify-between text-[10px] text-[color:var(--color-faint)]">
          <span>{formatCurrency(geom.lo)}</span>
          <span>
            <span className="text-[color:var(--color-warn)]">│</span> today {Number.isFinite(underlyingPrice) ? formatCurrency(underlyingPrice) : "—"} ·{" "}
            ┆ breakeven
          </span>
          <span>{formatCurrency(geom.hi)}</span>
        </div>
        <p className="mt-3 text-[10px] leading-snug text-[color:var(--color-faint)]">
          At expiration only, ignoring time value and early assignment. Informational, not advice.
        </p>
      </div>
    </div>
  );
}
