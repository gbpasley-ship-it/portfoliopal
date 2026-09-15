"use client";

import { useMemo } from "react";
import { usePortfolio } from "@/hooks/usePortfolio";
import { useJson } from "@/hooks/useJson";
import type { NewsResponse } from "@/lib/api-types";
import { uniqueSymbols } from "@/lib/portfolio/math";
import { NewsList } from "@/components/news/NewsList";
import { DemoBadge } from "@/components/ui/DemoBadge";

export function NewsView() {
  const { holdings, ready } = usePortfolio();
  const symbols = useMemo(() => uniqueSymbols(holdings).sort(), [holdings]);

  const marketState = useJson<NewsResponse>(`/api/news?scope=market&limit=12`, {
    refreshMs: 120000,
  });
  const holdingsState = useJson<NewsResponse>(
    symbols.length ? `/api/news?symbols=${symbols.join(",")}&limit=18` : null,
    { refreshMs: 120000 },
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[color:var(--color-text)]">News</h1>
          <p className="mt-1 text-sm text-[color:var(--color-muted)]">
            Headlines for your holdings and the broader market.
          </p>
        </div>
        <DemoBadge />
      </div>

      {ready && symbols.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold text-[color:var(--color-text)]">
            Your holdings
          </h2>
          <NewsList
            articles={holdingsState.data?.articles}
            loading={holdingsState.loading}
            emptyLabel="No headlines for your holdings yet."
          />
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold text-[color:var(--color-text)]">Markets</h2>
        <NewsList articles={marketState.data?.articles} loading={marketState.loading} />
      </section>
    </div>
  );
}
