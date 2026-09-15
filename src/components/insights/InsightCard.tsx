import Link from "next/link";
import type { Insight, InsightLevel } from "@/lib/insights/types";

const LEVEL_META: Record<InsightLevel, { label: string; bar: string; chip: string }> = {
  risk: {
    label: "Risk",
    bar: "var(--color-down)",
    chip: "bg-[color:var(--color-down-soft)] text-[color:var(--color-down)]",
  },
  watch: {
    label: "Watch",
    bar: "var(--color-warn)",
    chip: "bg-[color:var(--color-warn-soft)] text-[color:var(--color-warn)]",
  },
  positive: {
    label: "Opportunity",
    bar: "var(--color-up)",
    chip: "bg-[color:var(--color-up-soft)] text-[color:var(--color-up)]",
  },
  info: {
    label: "FYI",
    bar: "var(--color-faint)",
    chip: "bg-[color:var(--color-surface-2)] text-[color:var(--color-muted)]",
  },
};

export function InsightCard({ insight }: { insight: Insight }) {
  const meta = LEVEL_META[insight.level];
  return (
    <div
      className="relative overflow-hidden rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-4 pl-5"
      style={{ boxShadow: `inset 3px 0 0 0 ${meta.bar}` }}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.chip}`}>
          {meta.label}
        </span>
        {insight.symbol && (
          <Link
            href={`/holdings/${insight.symbol}`}
            className="tnum text-xs font-semibold text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
          >
            {insight.symbol}
          </Link>
        )}
      </div>
      <p className="text-sm font-semibold text-[color:var(--color-text)]">{insight.title}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-[color:var(--color-muted)]">
        {insight.detail}
      </p>
    </div>
  );
}
