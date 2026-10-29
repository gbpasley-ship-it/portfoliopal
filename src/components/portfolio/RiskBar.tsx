import Link from "next/link";
import type { Position } from "@/lib/portfolio/types";
import { fmtPct } from "@/components/analysis/metrics";
import { formatCurrency } from "@/lib/format";

const NAMED = 4;
/** Accent for the largest, then steps of blue — distinct in lightness, not just hue. */
const SHADES = ["var(--color-brand)", "var(--color-risk-2)", "var(--color-risk-3)", "var(--color-risk-4)"];
const OTHERS = "var(--color-risk-rest)";

/**
 * "Where your risk sits": one stacked bar of position weights, plus the plain
 * arithmetic of what a 10% drop in the largest holding would do. Facts only.
 */
export function RiskBar({ positions }: { positions: Position[] }) {
  const priced = positions
    .filter((p) => Number.isFinite(p.marketValue) && p.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  if (priced.length === 0) return null;
  const named = priced.slice(0, NAMED);
  const rest = priced.slice(NAMED).reduce((s, p) => s + p.weight, 0);
  const top2 = priced.slice(0, 2).reduce((s, p) => s + p.weight, 0);
  const largest = priced[0];
  const label = [...named.map((p) => `${p.symbol} ${fmtPct(p.weight, 0)}`), rest > 0 ? `others ${fmtPct(rest, 0)}` : ""]
    .filter(Boolean)
    .join(", ");

  return (
    <section className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-3.5">
      <h2 className="mb-2.5 text-sm font-semibold text-[color:var(--color-text)]">Where your risk sits</h2>
      <div className="flex h-3.5 gap-0.5 overflow-hidden rounded" role="img" aria-label={`Weights: ${label}`}>
        {named.map((p, i) => (
          <span key={p.symbol} style={{ width: `${p.weight * 100}%`, background: SHADES[i] }} />
        ))}
        {rest > 0 && <span style={{ width: `${rest * 100}%`, background: OTHERS }} />}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[color:var(--color-muted)]">
        {named.map((p, i) => (
          <li key={p.symbol} className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: SHADES[i] }} aria-hidden="true" />
            <Link href={`/holdings/${p.symbol}`} className="tnum hover:text-[color:var(--color-text)]">
              {p.symbol} {fmtPct(p.weight, 0)}
            </Link>
          </li>
        ))}
        {rest > 0 && (
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: OTHERS }} aria-hidden="true" />
            <span className="tnum">others {fmtPct(rest, 0)}</span>
          </li>
        )}
      </ul>
      <p className="mt-2.5 text-[13px] leading-relaxed text-[color:var(--color-muted)]">
        {priced.length > 1 && (
          <>
            Top 2 positions = <span className="tnum text-[color:var(--color-text)]">{fmtPct(top2, 0)}</span> of your stocks.{" "}
          </>
        )}
        A 10% drop in {largest.symbol} would move you{" "}
        <span className="tnum text-[color:var(--color-down)]">−{formatCurrency(largest.marketValue * 0.1)}</span>.
      </p>
    </section>
  );
}
