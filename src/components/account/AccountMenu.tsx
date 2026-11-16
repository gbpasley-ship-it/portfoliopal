"use client";

import { useEffect, useRef, useState } from "react";
import { useCloudSync, type SyncStatus } from "./CloudSyncProvider";

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function statusLine(status: SyncStatus, lastSyncedAt: number | null): { text: string; tone: "ok" | "warn" | "muted" } {
  switch (status) {
    case "syncing":
      return { text: "Saving to your account…", tone: "muted" };
    case "synced": {
      if (!lastSyncedAt) return { text: "Saved to your account", tone: "ok" };
      const t = new Date(lastSyncedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      return { text: `Saved to your account · ${t}`, tone: "ok" };
    }
    case "offline":
      return { text: "Can't reach your account. Changes are kept on this device and will save when it's back.", tone: "warn" };
    case "conflict":
      return { text: "Choose which portfolio to keep", tone: "warn" };
    default:
      return { text: "Checking your account…", tone: "muted" };
  }
}

/** Header control: "Sign in" (Google) when signed out; avatar + menu when signed in. */
export function AccountMenu() {
  const { enabled, user, status, lastSyncedAt, signIn, signOut, deleteAccount } = useCloudSync();
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!enabled) return null;

  if (!user) {
    return (
      <button
        onClick={signIn}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[color:var(--color-border)] px-3 text-sm font-semibold text-[color:var(--color-text)] hover:bg-[color:var(--color-surface-2)]"
      >
        <GoogleMark />
        Sign in
      </button>
    );
  }

  const line = statusLine(status, lastSyncedAt);
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();
  const dot = status === "offline" || status === "conflict" ? "bg-[color:var(--color-warn)]" : status === "synced" ? "bg-[color:var(--color-up)]" : "";

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => {
          setOpen((o) => !o);
          setConfirmDelete(false);
          setDeleteFailed(false);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${user.email}`}
        className="relative grid h-9 w-9 place-items-center rounded-full border border-[color:var(--color-border)] bg-[color:var(--color-surface-2)] text-sm font-semibold text-[color:var(--color-text)] hover:border-[color:var(--color-muted)]"
      >
        {initial}
        {dot && <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[color:var(--color-header)] ${dot}`} />}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-11 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-[color:var(--color-border)] bg-[color:var(--color-surface)] p-2 shadow-2xl"
        >
          <div className="px-2 pb-2 pt-1">
            <div className="truncate text-sm font-semibold text-[color:var(--color-text)]">{user.name}</div>
            <div className="truncate text-xs text-[color:var(--color-muted)]">{user.email}</div>
            <div
              className={`mt-2 text-xs leading-relaxed ${
                line.tone === "ok" ? "text-[color:var(--color-up)]" : line.tone === "warn" ? "text-[color:var(--color-brand-text)]" : "text-[color:var(--color-muted)]"
              }`}
            >
              {line.text}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[color:var(--color-faint)]">
              Your account saves your trades and option prices so they follow you to any device. No bank login — Perch never connects to
              your brokerage.{" "}
              <a href="/privacy" className="underline hover:text-[color:var(--color-text)]">
                Privacy
              </a>
            </p>
          </div>
          <div className="border-t border-[color:var(--color-border)] pt-1">
            <MenuItem onClick={() => void signOut().then(() => setOpen(false))}>Sign out</MenuItem>
            <MenuItem onClick={() => void signOut({ clearDevice: true }).then(() => setOpen(false))}>Sign out and remove from this device</MenuItem>
            {!confirmDelete ? (
              <MenuItem danger onClick={() => setConfirmDelete(true)}>
                Delete account…
              </MenuItem>
            ) : (
              <div className="rounded-lg bg-[color:var(--color-surface-2)] p-2 text-xs text-[color:var(--color-muted)]">
                Delete your Perch account and the portfolio saved in it? This can&apos;t be undone. This device keeps its own copy.
                {deleteFailed && <div className="mt-1 text-[color:var(--color-down)]">Couldn&apos;t delete right now — try again.</div>}
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={async () => {
                      const ok = await deleteAccount();
                      if (ok) setOpen(false);
                      else setDeleteFailed(true);
                    }}
                    className="rounded-md bg-[color:var(--color-down)] px-3 py-1.5 font-semibold text-[color:var(--color-bg)]"
                  >
                    Delete account
                  </button>
                  <button onClick={() => setConfirmDelete(false)} className="rounded-md px-3 py-1.5 font-semibold text-[color:var(--color-text)]">
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      role="menuitem"
      onClick={onClick}
      className={`block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-[color:var(--color-surface-2)] ${
        danger ? "text-[color:var(--color-down)]" : "text-[color:var(--color-text)]"
      }`}
    >
      {children}
    </button>
  );
}

/** One-line banner for sign-in results ("Signed in as…", "Sign-in didn't complete…"). */
export function AccountNotice() {
  const { notice, dismissNotice } = useCloudSync();
  if (!notice) return null;
  return (
    <div className="border-b border-[color:var(--color-border)] bg-[color:var(--color-surface)]">
      <div className="mx-auto flex w-full max-w-6xl items-start gap-3 px-4 py-2 text-xs text-[color:var(--color-muted)]">
        <span className="min-w-0 flex-1">{notice}</span>
        <button onClick={dismissNotice} aria-label="Dismiss" className="text-[color:var(--color-faint)] hover:text-[color:var(--color-text)]">
          ✕
        </button>
      </div>
    </div>
  );
}
