import type { InsightLevel } from "@/lib/insights/types";

/** The small level chip on insight cards and their dialog. */
export const INSIGHT_TAG: Record<InsightLevel, { label: string; className: string }> = {
  risk: { label: "Risk", className: "border border-[color:var(--color-down)] text-[color:var(--color-down)]" },
  watch: { label: "Watch", className: "bg-[color:var(--color-brand)] text-[color:var(--color-brand-ink)]" },
  positive: { label: "Opportunity", className: "border border-[color:var(--color-up)] text-[color:var(--color-up)]" },
  info: { label: "FYI", className: "border border-[color:var(--color-info)] text-[color:var(--color-info)]" },
};
