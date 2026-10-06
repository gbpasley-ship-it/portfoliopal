"use client";

import type { NewsArticle } from "@/lib/market/types";
import { useHoldingRefs } from "@/hooks/useHoldingRefs";
import { NewsCard } from "./NewsCard";

export function NewsList({
  articles,
  loading,
  emptyLabel = "No headlines yet.",
}: {
  articles: NewsArticle[] | undefined;
  loading?: boolean;
  emptyLabel?: string;
}) {
  const holdings = useHoldingRefs();
  if (loading && !articles) {
    return (
      <div className="grid gap-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)]"
          />
        ))}
      </div>
    );
  }
  if (!articles || articles.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[color:var(--color-border)] p-4 text-sm text-[color:var(--color-muted)]">
        {emptyLabel}
      </p>
    );
  }
  return (
    <div className="grid gap-3">
      {articles.map((a) => (
        <NewsCard key={a.id} article={a} holdings={holdings} />
      ))}
    </div>
  );
}
