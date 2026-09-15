import type { Insight } from "@/lib/insights/types";
import { InsightCard } from "./InsightCard";
import { Disclaimer } from "@/components/ui/Disclaimer";

export function InsightsPanel({
  insights,
  title = "What to look at",
  emptyLabel = "Nothing urgent right now. Your positions look steady against the latest signals.",
}: {
  insights: Insight[];
  title?: string;
  emptyLabel?: string;
}) {
  return (
    <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)]/40 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[color:var(--color-text)]">{title}</h2>
        <span className="tnum text-xs text-[color:var(--color-faint)]">{insights.length}</span>
      </div>
      {insights.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[color:var(--color-border)] p-4 text-sm text-[color:var(--color-muted)]">
          {emptyLabel}
        </p>
      ) : (
        <div className="grid gap-3">
          {insights.map((i) => (
            <InsightCard key={i.id} insight={i} />
          ))}
        </div>
      )}
      <Disclaimer className="mt-4" />
    </section>
  );
}
