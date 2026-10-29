"use client";

import { useState } from "react";
import type { Insight } from "@/lib/insights/types";
import type { PortfolioSummary, Position } from "@/lib/portfolio/types";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { InsightDialog } from "./InsightDialog";
import { INSIGHT_TAG } from "./insightTag";

const SHOW = 3;

/**
 * "Worth a look": the insight engine's top observations as a row of cards
 * (all of them on demand). Each card opens a fuller explanation with a
 * hand-off to Ask Perch. Considerations, never advice — the disclaimer stays
 * with them.
 */
export function WorthALook({
  insights,
  positions = [],
  summary,
}: {
  insights: Insight[];
  /** to show the numbers behind each observation */
  positions?: Position[];
  summary?: PortfolioSummary;
}) {
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = all ? insights : insights.slice(0, SHOW);
  const open = insights.find((i) => i.id === openId) ?? null;

  return (
    <section aria-labelledby="worth-a-look">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id="worth-a-look" className="text-sm font-semibold text-[color:var(--color-text)]">
          Worth a look{" "}
          {insights.length > SHOW && (
            <span className="font-normal text-[color:var(--color-muted)]">
              · {all ? insights.length : `${SHOW} of ${insights.length}`}
            </span>
          )}
        </h2>
        {insights.length > SHOW && (
          <button onClick={() => setAll((v) => !v)} className="text-xs font-medium text-[color:var(--color-brand-text)] hover:underline">
            {all ? "Show fewer" : "See all"}
          </button>
        )}
      </div>
      {insights.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[color:var(--color-border)] p-4 text-sm text-[color:var(--color-muted)]">
          Nothing stands out right now — your positions look steady against the latest signals.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((i) => (
            <button
              key={i.id}
              onClick={() => setOpenId(i.id)}
              aria-haspopup="dialog"
              className="group flex flex-col rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-3.5 text-left transition-colors hover:border-[color:var(--color-brand)]/60 hover:bg-[color:var(--color-surface-2)]"
            >
              <span className="flex items-center gap-2">
                <span className={`tnum rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${INSIGHT_TAG[i.level].className}`}>
                  {INSIGHT_TAG[i.level].label}
                </span>
                {i.symbol && <span className="tnum text-xs font-semibold text-[color:var(--color-muted)]">{i.symbol}</span>}
              </span>
              <span className="mt-2 text-[15px] font-semibold text-[color:var(--color-text)]">{i.title}</span>
              <span className="mt-1 text-[13px] leading-relaxed text-[color:var(--color-muted)]">{i.detail}</span>
              <span className="mt-auto pt-2 text-xs font-medium text-[color:var(--color-brand-text)] opacity-80 group-hover:opacity-100">
                Learn more →
              </span>
            </button>
          ))}
        </div>
      )}
      <Disclaimer className="mt-2" />
      {open && (
        <InsightDialog
          insight={open}
          position={open.symbol ? positions.find((p) => p.symbol === open.symbol) : null}
          summary={summary}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  );
}
