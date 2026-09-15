import Link from "next/link";
import type { NewsArticle, NewsSentiment } from "@/lib/market/types";
import { formatRelativeTime } from "@/lib/format";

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
  return (
    <article className="rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-4 transition-colors hover:border-[color:var(--color-elevated)]">
      <div className="mb-1.5 flex items-center gap-2 text-xs text-[color:var(--color-faint)]">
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
    </article>
  );
}
