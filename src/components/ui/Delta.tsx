import { formatSignedCurrency, formatSignedPercent } from "@/lib/format";

interface DeltaProps {
  /** dollar change; omit to show percent only */
  value?: number;
  /** fraction change; omit to show currency only */
  pct?: number;
  className?: string;
  /** force direction color even if value is 0 */
  positive?: boolean;
}

/** Colored, signed change text (green up / red down). */
export function Delta({ value, pct, className = "", positive }: DeltaProps) {
  const basis = positive !== undefined ? (positive ? 1 : -1) : (value ?? pct ?? 0);
  const up = basis > 0;
  const flat = basis === 0;
  const color = flat
    ? "text-[color:var(--color-muted)]"
    : up
      ? "text-[color:var(--color-up)]"
      : "text-[color:var(--color-down)]";
  const parts: string[] = [];
  if (value !== undefined) parts.push(formatSignedCurrency(value));
  if (pct !== undefined) parts.push(value !== undefined ? `(${formatSignedPercent(pct)})` : formatSignedPercent(pct));
  return <span className={`tnum ${color} ${className}`}>{parts.join(" ")}</span>;
}
