"use client";

import { Logo } from "@/components/ui/Logo";
import { useCloudSync } from "@/components/account/CloudSyncProvider";

export function EmptyState({
  onAdd,
  onImport,
  onRestore,
  onLoadSample,
}: {
  onAdd: () => void;
  onImport: () => void;
  onRestore: () => void;
  onLoadSample: () => void;
}) {
  const accountsOn = useCloudSync().enabled === true;
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-8 text-center animate-in">
      <div className="mb-4 flex justify-center">
        <Logo withWordmark={false} size={44} />
      </div>
      <h1 className="text-xl font-semibold text-[color:var(--color-text)]">Track your portfolio on Perch</h1>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[color:var(--color-muted)]">
        Add your holdings to see live-style performance across every timeframe, the news that moves
        each position, and a clear read on what to look at next.
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <button
          onClick={onAdd}
          className="rounded-lg bg-[color:var(--color-brand)] px-5 py-2.5 text-sm font-semibold text-[color:var(--color-brand-ink)] hover:opacity-90"
        >
          Add your first holding
        </button>
        <button
          onClick={onImport}
          className="rounded-lg border border-[color:var(--color-border)] px-5 py-2.5 text-sm font-semibold text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
        >
          Import CSV or screenshot
        </button>
        <button
          onClick={onLoadSample}
          className="rounded-lg border border-[color:var(--color-border)] px-5 py-2.5 text-sm font-semibold text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
        >
          Load a sample portfolio
        </button>
      </div>
      <button onClick={onRestore} className="mt-3 text-xs font-medium text-[color:var(--color-brand-text)] hover:underline">
        Moving from another browser or device? Restore a backup
      </button>
      <p className="mt-5 text-[11px] leading-relaxed text-[color:var(--color-faint)]">
        Your holdings are stored in this browser.{" "}
        {accountsOn
          ? "Sign in with Google (optional) to also save them to your account and use them on any device."
          : "No account needed."}{" "}
        No bank or brokerage linking. (Screenshot import sends the image to our AI to read it; it isn&apos;t stored.)
      </p>
    </div>
  );
}
