"use client";

import { useMemo, useRef, useState } from "react";
import type { SeriesPoint } from "@/lib/portfolio/types";

const W = 1000;
const H = 320;
const PAD_Y = 18;

/**
 * Lightweight, dependency-free area chart in the Robinhood mold: a single line
 * with a gradient fill, a dashed baseline at the window start, and a scrub
 * crosshair. onScrub reports the hovered index so the header can update.
 */
export function PerformanceChart({
  points,
  positive,
  height = 300,
  onScrub,
  baseline,
  emptyMessage = "Not enough data to chart yet.",
  formatTime,
}: {
  points: SeriesPoint[];
  positive: boolean;
  height?: number;
  onScrub?: (index: number | null) => void;
  /** value for the dashed reference line (e.g. yesterday's close); defaults to the first point */
  baseline?: number;
  emptyMessage?: string;
  /** label for the hovered point's time, shown at the foot of the crosshair (e.g. "Tue, Oct 27, 10:30 AM ET") */
  formatTime?: (t: number) => string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const color = positive ? "var(--color-up)" : "var(--color-down)";

  const geom = useMemo(() => {
    if (points.length < 2) return null;
    const values = points.map((p) => p.value);
    if (baseline !== undefined && Number.isFinite(baseline)) values.push(baseline);
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (min === max) {
      min -= 1;
      max += 1;
    }
    const span = max - min;
    const x = (i: number) => (i / (points.length - 1)) * W;
    const y = (v: number) => PAD_Y + (1 - (v - min) / span) * (H - 2 * PAD_Y);
    const line = points
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)},${y(p.value).toFixed(2)}`)
      .join(" ");
    const area = `${line} L${W},${H} L0,${H} Z`;
    const ref0 = baseline !== undefined && Number.isFinite(baseline) ? baseline : points[0].value;
    return { x, y, line, area, baseY: y(ref0) };
  }, [points, baseline]);

  if (!geom) {
    return (
      <div
        style={{ height }}
        className="grid place-items-center text-sm text-[color:var(--color-muted)]"
      >
        {emptyMessage}
      </div>
    );
  }

  const indexFromClientX = (clientX: number): number | null => {
    const el = ref.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return null;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * (points.length - 1));
  };

  const move = (clientX: number) => {
    const i = indexFromClientX(clientX);
    if (i === null) return;
    setHover(i);
    onScrub?.(i);
  };
  const leave = () => {
    setHover(null);
    onScrub?.(null);
  };

  const hx = hover !== null ? geom.x(hover) : null;
  const hy = hover !== null ? geom.y(points[hover].value) : null;
  const timeLabel = hover !== null && formatTime ? formatTime(points[hover].t) : "";
  // 0 at the left edge → 1 at the right; the label slides so it never overflows.
  const ratio = hx !== null ? hx / W : 0;

  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={height}
        preserveAspectRatio="none"
        className="touch-pan-y select-none"
        onMouseMove={(e) => move(e.clientX)}
        onMouseLeave={leave}
        onTouchStart={(e) => e.touches[0] && move(e.touches[0].clientX)}
        onTouchMove={(e) => e.touches[0] && move(e.touches[0].clientX)}
        onTouchEnd={leave}
      >
        <defs>
          <linearGradient id="perch-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={geom.area} fill="url(#perch-area)" />
        <line
          x1="0"
          y1={geom.baseY}
          x2={W}
          y2={geom.baseY}
          stroke="var(--color-border)"
          strokeWidth="1"
          strokeDasharray="3 7"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={geom.line}
          fill="none"
          stroke={color}
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {hx !== null && hy !== null && (
          <g>
            <line
              x1={hx}
              y1="0"
              x2={hx}
              y2={H}
              stroke="var(--color-faint)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={hx} cy={hy} r="5" fill={color} vectorEffect="non-scaling-stroke" />
          </g>
        )}
      </svg>
      {timeLabel && (
        <span
          className="tnum pointer-events-none absolute bottom-1 whitespace-nowrap rounded border border-[color:var(--color-border)] bg-[color:var(--color-elevated)] px-1.5 py-0.5 text-[11px] text-[color:var(--color-text)]"
          style={{ left: `${ratio * 100}%`, transform: `translateX(-${ratio * 100}%)` }}
        >
          {timeLabel}
        </span>
      )}
    </div>
  );
}
