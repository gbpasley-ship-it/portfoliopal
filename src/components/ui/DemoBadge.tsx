"use client";

import { useStatus } from "@/hooks/useStatus";

/**
 * Honest labelling, driven by runtime status:
 * - all simulated  -> "Demo data"
 * - live prices but sample news -> "Live prices · sample news"
 * - fully live -> nothing
 *
 * Data accuracy / trust is the #1 failure mode for tools like this, so we never
 * let simulated data pass as the real market.
 */
export function DemoBadge({ className = "" }: { className?: string }) {
  const status = useStatus();
  if (!status) return null;
  if (status.pricesLive && status.newsLive) return null;

  const allDemo = !status.pricesLive;
  const label = allDemo ? "Demo data" : "Live prices · sample news";
  const title = allDemo
    ? "Prices and news here are simulated sample data, not the live market. Add a Twelve Data API key to go live."
    : "Prices are live from Twelve Data. News is still simulated sample data until a news provider is connected.";

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border border-[color:var(--color-warn)]/40 bg-[color:var(--color-warn-soft)] px-2.5 py-1 text-[11px] font-medium text-[color:var(--color-warn)] ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[color:var(--color-warn)]" />
      {label}
    </span>
  );
}
