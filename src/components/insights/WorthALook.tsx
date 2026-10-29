"use client";

import Link from "next/link";
import { useState } from "react";
import type { Insight, InsightLevel } from "@/lib/insights/types";
import { Disclaimer } from "@/components/ui/Disclaimer";

const SHOW = 3;

const TAG: Record<InsightLevel, { label: string; className: string }> = {
  risk: { label: "Risk", className: "border border-[color:var(--color-down)] text-[color:var(--color-down)]" },
  watch: { label: "Watch", className: "bg-[color:var(--color-brand)] text-[color:var(--color-brand-ink)]" },
  positive: { label: "Opportunity", className: "border border-[color:var(--color-up)] text-[color:var(--color-up)]" },
  info: { label: "FYI", className: "border border-[color:var(--color-info)] text-[color:var(--color-info)]" },
};

/**
 * "Worth a look": the insight engine's top observations as a row of cards
 * (all of them on demand). Considerations, never advice — the disclaimer
 * stays with them.
 */
export function WorthALook({ insights }: { insights: Insight[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? insights : insights.slice(0, SHOW);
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
            <article key={i.id} className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-3.5">
              <div className="flex items-center gap-2">
                <span className={`tnum rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${TAG[i.level].className}`}>
                  {TAG[i.level].label}
                </span>
                {i.symbol && (
                  <Link href={`/holdings/${i.symbol}`} className="tnum text-xs font-semibold text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]">
                    {i.symbol}
                  </Link>
                )}
              </div>
              <h3 className="mt-2 text-[15px] font-semibold text-[color:var(--color-text)]">{i.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-[color:var(--color-muted)]">{i.detail}</p>
            </article>
          ))}
        </div>
      )}
      <Disclaimer className="mt-2" />
    </section>
  );
}
