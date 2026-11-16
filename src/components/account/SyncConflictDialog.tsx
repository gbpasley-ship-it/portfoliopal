"use client";

import { backupFilename, makeBackup } from "@/lib/portfolio/backup";
import { describePortfolio, type CloudPortfolio } from "@/lib/sync/payload";

/**
 * Both this device and the account changed since they last matched. We never
 * pick for the user — show both and let them choose (with a backup escape hatch).
 */
export function SyncConflictDialog({
  device,
  cloud,
  cloudUpdatedAt,
  email,
  onKeep,
}: {
  device: CloudPortfolio;
  cloud: CloudPortfolio;
  cloudUpdatedAt: string;
  email: string;
  onKeep: (keep: "device" | "cloud") => void;
}) {
  const saved = new Date(cloudUpdatedAt);
  const savedLabel = Number.isFinite(saved.getTime())
    ? saved.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "earlier";

  const downloadDeviceCopy = () => {
    const now = new Date();
    const blob = new Blob([JSON.stringify(makeBackup(device.trades, now), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = backupFilename(now, "json");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="fixed inset-0 z-50 grid grid-cols-1 place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="sync-conflict-title">
      <div className="w-full min-w-0 max-w-md rounded-2xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-5 shadow-2xl animate-in">
        <h2 id="sync-conflict-title" className="text-base font-semibold text-[color:var(--color-text)]">
          Which portfolio should Perch keep?
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[color:var(--color-muted)]">
          This device and your account{email ? ` (${email})` : ""} both have a portfolio, and they don&apos;t match. Pick one — it
          replaces the other everywhere you&apos;re signed in.
        </p>

        <div className="mt-4 grid gap-2">
          <button
            onClick={() => onKeep("device")}
            className="rounded-xl border border-[color:var(--color-border)] px-4 py-3 text-left hover:bg-[color:var(--color-surface-2)]"
          >
            <div className="text-sm font-semibold text-[color:var(--color-text)]">Keep this device&apos;s portfolio</div>
            <div className="tnum mt-0.5 text-xs text-[color:var(--color-muted)]">{describePortfolio(device)} · saves it to your account</div>
          </button>
          <button
            onClick={() => onKeep("cloud")}
            className="rounded-xl border border-[color:var(--color-border)] px-4 py-3 text-left hover:bg-[color:var(--color-surface-2)]"
          >
            <div className="text-sm font-semibold text-[color:var(--color-text)]">Keep the one in your account</div>
            <div className="tnum mt-0.5 text-xs text-[color:var(--color-muted)]">
              {describePortfolio(cloud)} · saved {savedLabel} · replaces this device&apos;s copy
            </div>
          </button>
        </div>

        <button onClick={downloadDeviceCopy} className="mt-4 text-xs font-medium text-[color:var(--color-brand-text)] hover:underline">
          Not sure? Download a backup of this device&apos;s portfolio first
        </button>
      </div>
    </div>
  );
}
