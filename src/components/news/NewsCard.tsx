"use client";

import Link from "next/link";
import type { NewsArticle, NewsSentiment } from "@/lib/market/types";
import { formatRelativeTime } from "@/lib/format";
import { useAssistant } from "@/components/assistant/AssistantProvider";

const SENTIMENT_COLOR: Record<NewsSentiment, string> = {
  positive: "var(--color-up)",
  negative: "var(--color-down)",
  neutral: "var(--color-faint)",
};

const SENTIMENT_LABEL: Record<NewsSentiment, string> = {
  positive: "Bullish tone",
  negative: "Bearish tone",
  neutral: "Neutral",
};

export function NewsCard({ article }: { article: NewsArticle }) {
  const { explainArticle } = useAssistant();
  const micro = Boolean(article.symbol);
  return (
    <article className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-4 transition-colors hover:border-[color:var(--color-elevated)]">
      <div className="mb-1.5 flex items-center gap-2 text-xs text-[color:var(--color-faint)]">
        <span
          title={micro ? "Micro — news about a specific company you can own" : "Macro — market- or economy-wide news"}
          className={
            micro
              ? "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide border border-[color:var(--color-brand)]/40 text-[color:var(--color-brand)]"
              : "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide border border-[color:var(--color-border)] text-[color:var(--color-muted)]"
          }
        >
          {micro ? "Micro" : "Macro"}
        </span>
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: SENTIMENT_COLOR[article.sentiment] }}
          title={SENTIMENT_LABEL[article.sentiment]}
        />
        <span className="font-medium text-[color:var(--color-muted)]">{article.source}</span>
        <span aria-hidden="true">·</span>
        <span className="tnum">{formatRelativeTime(article.publishedAt)}</span>
        {article.symbol && (
          <Link
            href={`/holdings/${article.symbol}`}
            className="tnum ml-auto rounded bg-[color:var(--color-surface-2)] px-1.5 py-0.5 font-semibold text-[color:var(--color-muted)] hover:text-[color:var(--color-text)]"
          >
            {article.symbol}
          </Link>
        )}
      </div>
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block text-sm font-semibold leading-snug text-[color:var(--color-text)] hover:underline"
      >
        {article.headline}
      </a>
      <p className="mt-1 text-[13px] leading-relaxed text-[color:var(--color-muted)]">
        {article.summary}
      </p>
      {article.bullets && article.bullets.length > 0 && (
        <ul className="mt-2 space-y-1">
          {article.bullets.map((b, i) => (
            <li
              key={i}
              className="flex gap-2 text-[13px] leading-snug text-[color:var(--color-muted)]"
            >
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[color:var(--color-brand)]" />
              <span>{b}</span>
            </li>
          ))}
        </ul>
      )}
      <button
        onClick={() =>
          explainArticle({
            headline: article.headline,
            summary: article.summary,
            source: article.source,
            symbol: article.symbol,
            sentiment: article.sentiment,
          })
        }
        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[color:var(--color-border)] px-2.5 py-1.5 text-xs font-medium text-[color:var(--color-brand)] transition-colors hover:bg-[color:var(--color-surface-2)]"
      >
        <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
          <path
            d="M12 3l1.8 4.9L18.7 9l-4.9 1.8L12 15l-1.8-4.2L5.3 9l4.9-1.1L12 3z"
            fill="currentColor"
          />
        </svg>
        Explain in plain English
      </button>
    </article>
  );
}
