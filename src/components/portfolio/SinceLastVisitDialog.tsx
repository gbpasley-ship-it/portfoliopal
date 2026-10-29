"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useJson } from "@/hooks/useJson";
import type { NewsResponse } from "@/lib/api-types";
import type { CompanyProfile, NewsArticle } from "@/lib/market/types";
import { mentionedHoldings } from "@/lib/news/match";
import { describeSummary, type SinceLastSummary } from "@/lib/portfolio/since-last";
import { formatCurrency, formatRelativeTime } from "@/lib/format";
import { useAssistant } from "@/components/assistant/AssistantProvider";
import { Delta } from "@/components/ui/Delta";
import { DemoBadge } from "@/components/ui/DemoBadge";

const WEEK = 7 * 24 * 60 * 60 * 1000;

/**
 * "Since you last checked": what the portfolio did since the last visit, the
 * biggest movers, news about the user's holdings published since then, and
 * earnings coming up this week. Descriptive only — no advice.
 */
export function SinceLastVisitDialog({
  summary,
  symbols,
  profiles,
  onClose,
}: {
  summary: SinceLastSummary;
  symbols: string[];
  profiles: Record<string, CompanyProfile | null>;
  onClose: () => void;
}) {
  const { ask } = useAssistant();
  const { headline, detail } = describeSummary(summary);
  const news = useJson<NewsResponse>(symbols.length ? `/api/news?symbols=${symbols.join(",")}&limit=24` : null);
  const market = useJson<NewsResponse>(`/api/news?scope=market&limit=30`);

  const refs = useMemo(() => symbols.map((symbol) => ({ symbol, name: profiles[symbol]?.name })), [symbols, profiles]);

  // Stories published since the last visit that name one of the user's holdings.
  const stories = useMemo(() => {
    const all: NewsArticle[] = [...(news.data?.articles ?? []), ...(market.data?.articles ?? [])];
    const seen = new Set<string>();
    return all
      .filter((a) => a.publishedAt > summary.since)
      .map((a) => ({ a, tags: mentionedHoldings(a, refs) }))
      .filter(({ a, tags }) => tags.length > 0 && !seen.has(a.headline) && seen.add(a.headline))
      .sort((x, y) => y.a.publishedAt - x.a.publishedAt)
      .slice(0, 5);
  }, [news.data, market.data, summary.since, refs]);

  // Read the clock once when the dialog opens (keeps rendering pure).
  const [now] = useState(() => Date.now());
  const earnings = symbols
    .map((s) => ({ symbol: s, at: profiles[s]?.nextEarnings }))
    .filter((e): e is { symbol: string; at: number } => typeof e.at === "number" && e.at >= now - 12 * 3600_000 && e.at <= now + WEEK)
    .sort((a, b) => a.at - b.at);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const askPerch = () => {
    const newsLine = stories.length ? ` Headlines since then: ${stories.map((s) => `"${s.a.headline}" (${s.tags.join(", ")})`).join("; ")}.` : "";
    onClose();
    ask(
      `Since I last checked (${formatRelativeTime(summary.since)}): ${headline} ${detail}${newsLine} In plain English, what happened and what might be behind these moves?`,
    );
  };

  // Holdings that barely moved (<0.05%) are noise in "Biggest moves".
  const moved = summary.movers.filter((m) => Math.abs(m.changePct) >= 0.0005).slice(0, 5);

  const newsLoading = (news.loading && !news.data) || (market.loading && !market.data);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="since-title">
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] shadow-2xl animate-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[color:var(--color-border)] px-5 py-4">
          <div>
            <h2 id="since-title" className="text-base font-semibold text-[color:var(--color-text)]">
              Since you last checked
            </h2>
            <p className="text-xs text-[color:var(--color-faint)]">
              {formatRelativeTime(summary.since)} · {new Date(summary.since).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <DemoBadge />
            <button onClick={onClose} aria-label="Close" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
              ✕
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="text-lg font-semibold leading-snug text-[color:var(--color-text)]">{headline}</p>
          <div className="mt-1 flex items-center gap-2 text-sm">
            <Delta value={summary.change} pct={summary.changePct} />
            <span className="tnum text-xs text-[color:var(--color-faint)]">
              {formatCurrency(summary.valueThen)} → {formatCurrency(summary.valueNow)}
            </span>
          </div>
          {detail && <p className="mt-2 text-sm leading-relaxed text-[color:var(--color-muted)]">{detail}</p>}

          {moved.length > 0 && (
            <>
              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-wide text-[color:var(--color-faint)]">Biggest moves</h3>
              <ul className="mt-2 divide-y divide-[color:var(--color-border-soft)]">
                {moved.map((m) => (
                  <li key={m.symbol} className="flex items-center justify-between py-1.5 text-sm">
                    <Link href={`/holdings/${m.symbol}`} onClick={onClose} className="tnum font-semibold text-[color:var(--color-text)] hover:underline">
                      {m.symbol}
                    </Link>
                    <Delta value={m.change} pct={m.changePct} />
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mt-5 text-[11px] font-medium uppercase tracking-wide text-[color:var(--color-faint)]">
            News about your holdings since then
          </h3>
          {newsLoading ? (
            <div className="mt-2 h-16 animate-pulse rounded-lg bg-[color:var(--color-surface-2)]" />
          ) : stories.length === 0 ? (
            <p className="mt-2 text-sm text-[color:var(--color-muted)]">No new stories naming your holdings.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {stories.map(({ a, tags }) => (
                <li key={a.id} className="rounded-lg border border-[color:var(--color-border)] px-3 py-2">
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-[13px] font-medium leading-snug text-[color:var(--color-text)] hover:underline">
                    {a.headline}
                  </a>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[color:var(--color-faint)]">
                    <span>
                      {a.source} · {formatRelativeTime(a.publishedAt)}
                    </span>
                    {tags.map((t) => (
                      <span key={t} className="tnum rounded border border-[color:var(--color-brand)]/40 bg-[color:var(--color-up-soft)] px-1 font-semibold text-[color:var(--color-brand-text)]">
                        {t}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {earnings.length > 0 && (
            <>
              <h3 className="mt-5 text-[11px] font-medium uppercase tracking-wide text-[color:var(--color-faint)]">Coming up this week</h3>
              <ul className="mt-2 space-y-1 text-sm text-[color:var(--color-muted)]">
                {earnings.map((e) => (
                  <li key={e.symbol}>
                    <span className="tnum font-semibold text-[color:var(--color-text)]">{e.symbol}</span> reports earnings{" "}
                    {new Date(e.at).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[color:var(--color-border)] px-5 py-3">
          <button
            onClick={askPerch}
            className="rounded-lg border border-[color:var(--color-border)] px-3 py-2 text-sm font-medium text-[color:var(--color-brand-text)] hover:bg-[color:var(--color-surface-2)]"
          >
            ✦ Ask Perch about this
          </button>
          <button
            onClick={onClose}
            className="rounded-lg bg-[color:var(--color-brand)] px-4 py-2 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
