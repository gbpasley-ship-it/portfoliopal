"use client";

import Link from "next/link";
import { useJson } from "@/hooks/useJson";
import type { NewsResponse } from "@/lib/api-types";
import { useAssistant } from "@/components/assistant/AssistantProvider";
import { formatRelativeTime } from "@/lib/format";
import { useHoldingRefs } from "@/hooks/useHoldingRefs";
import { mentionedHoldings } from "@/lib/news/match";

/** Compact macro-news card for the dashboard right rail. */
export function MarketSnapshot() {
  const { data, loading } = useJson<NewsResponse>("/api/news?scope=market&limit=3", {
    refreshMs: 180000,
  });
  const { explainArticle } = useAssistant();
  const articles = data?.articles ?? [];
  const holdings = useHoldingRefs();

  return (
    <section className="rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)]/40 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[color:var(--color-text)]">
          In the market today <span className="font-normal text-[color:var(--color-faint)]">· macro</span>
        </h2>
        <Link href="/news" className="text-xs text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]">
          All news →
        </Link>
      </div>

      {loading && articles.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-[color:var(--color-surface)]" />
          ))}
        </div>
      ) : (
        <ul className="space-y-2">
          {articles.map((a) => {
            const affected = mentionedHoldings(a, holdings);
            return (
              <li key={a.id}>
                <button
                  onClick={() =>
                    explainArticle({
                      headline: a.headline,
                      summary: a.summary,
                      source: a.source,
                      symbol: affected.length ? affected.join(", ") : a.symbol,
                      sentiment: a.sentiment,
                    })
                  }
                  className="w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-[color:var(--color-surface)]"
                >
                  <p className="text-[13px] font-medium leading-snug text-[color:var(--color-text)]">
                    {a.headline}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[color:var(--color-faint)]">
                    {a.source} · {formatRelativeTime(a.publishedAt)} · tap to explain
                  </p>
                  {affected.length > 0 && (
                    <p className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-[color:var(--color-faint)]">
                      Your holdings:
                      {affected.map((sym) => (
                        <span
                          key={sym}
                          className="tnum rounded border border-[color:var(--color-brand)]/40 bg-[color:var(--color-up-soft)] px-1 font-semibold text-[color:var(--color-brand)]"
                        >
                          {sym}
                        </span>
                      ))}
                    </p>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
