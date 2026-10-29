"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef } from "react";
import type { Insight } from "@/lib/insights/types";
import type { PortfolioSummary, Position } from "@/lib/portfolio/types";
import { explainInsight } from "@/lib/insights/explain";
import { useAssistant } from "@/components/assistant/AssistantProvider";
import { Disclaimer } from "@/components/ui/Disclaimer";
import { INSIGHT_TAG } from "./insightTag";

/**
 * The bigger read behind a "Worth a look" card: the numbers that triggered it,
 * what it means, questions to consider, and a hand-off to Ask Perch.
 */
export function InsightDialog({
  insight,
  position,
  summary,
  onClose,
}: {
  insight: Insight;
  position?: Position | null;
  summary?: PortfolioSummary | null;
  onClose: () => void;
}) {
  const { ask } = useAssistant();
  const e = useMemo(() => explainInsight(insight, position, summary), [insight, position, summary]);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const askPerch = () => {
    onClose();
    ask(e.askPrompt);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="insight-title">
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] shadow-2xl animate-in"
        onClick={(ev) => ev.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[color:var(--color-border)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`tnum rounded px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${INSIGHT_TAG[insight.level].className}`}>
                {INSIGHT_TAG[insight.level].label}
              </span>
              {insight.symbol && <span className="tnum text-xs font-semibold text-[color:var(--color-muted)]">{insight.symbol}</span>}
            </div>
            <h2 id="insight-title" className="mt-2 text-base font-semibold text-[color:var(--color-text)]">
              {insight.title}
            </h2>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="Close" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
            ✕
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <p className="leading-relaxed text-[color:var(--color-muted)]">{insight.detail}</p>

          {e.facts.length > 0 && (
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--color-muted)]">Why you&apos;re seeing this</h3>
              <dl className="mt-2 divide-y divide-[color:var(--color-border-soft)] rounded-lg border border-[color:var(--color-border)]">
                {e.facts.map((f) => (
                  <div key={f.label} className="flex items-baseline justify-between gap-3 px-3 py-2">
                    <dt className="text-xs text-[color:var(--color-muted)]">{f.label}</dt>
                    <dd className="tnum text-right text-[13px] text-[color:var(--color-text)]">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--color-muted)]">What it means</h3>
            <p className="mt-1.5 leading-relaxed text-[color:var(--color-text)]">{e.meaning}</p>
          </section>

          {e.consider.length > 0 && (
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[color:var(--color-muted)]">Questions to consider</h3>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-5 leading-relaxed text-[color:var(--color-text)] marker:text-[color:var(--color-faint)]">
                {e.consider.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          )}

          <Disclaimer />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[color:var(--color-border)] px-5 py-3">
          {insight.symbol && (
            <Link
              href={`/holdings/${insight.symbol}`}
              onClick={onClose}
              className="min-h-10 rounded-lg border border-[color:var(--color-border)] px-3 py-2 text-sm font-medium text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
            >
              Open {insight.symbol}
            </Link>
          )}
          <button
            onClick={askPerch}
            className="min-h-10 rounded-lg bg-[color:var(--color-brand)] px-4 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
          >
            Ask Perch to explain
          </button>
        </div>
      </div>
    </div>
  );
}
