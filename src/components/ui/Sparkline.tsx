import type { Candle } from "@/lib/market/types";

/** Tiny inline trend line for holding rows. */
export function Sparkline({
  candles,
  positive,
  width = 72,
  height = 28,
}: {
  candles: Candle[] | undefined;
  positive: boolean;
  width?: number;
  height?: number;
}) {
  if (!candles || candles.length < 2) {
    return <div style={{ width, height }} aria-hidden="true" />;
  }
  const values = candles.map((c) => c.c);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const stepX = width / (values.length - 1);
  const d = values
    .map((v, i) => {
      const x = i * stepX;
      const y = height - ((v - min) / span) * height;
      return `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
  const color = positive ? "var(--color-up)" : "var(--color-down)";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">
      <path d={d} stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
