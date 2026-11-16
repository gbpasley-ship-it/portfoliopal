"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DATA_CHANGED_EVENT,
  applyCloudPortfolio,
  clearDevicePortfolio,
  loadDevicePortfolio,
  loadSyncMemo,
  saveSyncMemo,
} from "@/lib/portfolio/storage";
import { decideSync } from "@/lib/sync/decide";
import { isEmptyPortfolio, parseCloudPortfolio, portfolioHash, type CloudPortfolio } from "@/lib/sync/payload";
import { SyncConflictDialog } from "./SyncConflictDialog";

/**
 * Optional Google account + cloud sync. The browser copy stays the one the
 * app reads; when signed in, this keeps the account's copy in step with it:
 * on sign-in / focus it reconciles (decideSync), and every local change is
 * saved up (debounced). If both sides changed, the user chooses.
 */
export interface AccountUser {
  id: string;
  email: string;
  name: string;
}

export type SyncStatus = "idle" | "syncing" | "synced" | "offline" | "conflict";

interface StoredPortfolio {
  data: unknown;
  version: number;
  updatedAt: string;
}

interface Conflict {
  device: CloudPortfolio;
  cloud: CloudPortfolio;
  cloudVersion: number;
  cloudUpdatedAt: string;
}

interface CloudSyncApi {
  /** null until /api/auth/me answers; false when accounts aren't configured */
  enabled: boolean | null;
  user: AccountUser | null;
  status: SyncStatus;
  lastSyncedAt: number | null;
  notice: string | null;
  dismissNotice: () => void;
  signIn: () => void;
  signOut: (opts?: { clearDevice?: boolean }) => Promise<void>;
  deleteAccount: () => Promise<boolean>;
}

const Ctx = createContext<CloudSyncApi | null>(null);

const DEBOUNCE_MS = 1200;
const FOCUS_RECHECK_MS = 60_000;

export function CloudSyncProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const userRef = useRef<AccountUser | null>(null);
  const conflictRef = useRef(false);
  const busyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCheckRef = useRef(0);
  const signinRef = useRef<string | null | undefined>(undefined);

  const lostSession = useCallback(() => {
    userRef.current = null;
    setUser(null);
    setStatus("idle");
  }, []);

  const markSynced = useCallback((userId: string, version: number, hash: string) => {
    saveSyncMemo({ userId, version, hash });
    setStatus("synced");
    setLastSyncedAt(Date.now());
  }, []);

  /** Save this device's portfolio, based on `baseVersion`. Returns false on conflict. */
  const push = useCallback(
    async (u: AccountUser, device: CloudPortfolio, baseVersion: number, keepalive = false): Promise<"ok" | "conflict" | "failed"> => {
      setStatus("syncing");
      try {
        const res = await fetch("/api/portfolio", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data: device, baseVersion }),
          keepalive,
        });
        if (res.status === 401) {
          lostSession();
          return "failed";
        }
        if (res.status === 409) return "conflict";
        if (!res.ok) {
          setStatus("offline");
          return "failed";
        }
        const j = (await res.json()) as { version: number };
        markSynced(u.id, j.version, portfolioHash(device));
        return "ok";
      } catch {
        setStatus("offline");
        return "failed";
      }
    },
    [lostSession, markSynced],
  );

  /** Compare this device with the account and do the safe thing (or ask). */
  const reconcile = useCallback(async () => {
    const u = userRef.current;
    if (!u || conflictRef.current || busyRef.current) return;
    busyRef.current = true;
    lastCheckRef.current = Date.now();
    setStatus("syncing");
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch("/api/portfolio", { cache: "no-store" });
        if (res.status === 401) return lostSession();
        if (!res.ok) return setStatus("offline");
        const stored = ((await res.json()) as { portfolio: StoredPortfolio | null }).portfolio;
        const cloudData = stored ? parseCloudPortfolio(stored.data) : null;
        if (stored && !cloudData) return setStatus("offline"); // unreadable — leave both alone

        const device = loadDevicePortfolio();
        const deviceHash = portfolioHash(device);
        const cloudHash = cloudData ? portfolioHash(cloudData) : "";
        const action = decideSync({
          userId: u.id,
          localHash: deviceHash,
          localEmpty: isEmptyPortfolio(device),
          cloud: stored && cloudData ? { version: stored.version, hash: cloudHash, empty: isEmptyPortfolio(cloudData) } : null,
          memo: loadSyncMemo(),
        });

        if (action.kind === "none") {
          saveSyncMemo({ userId: u.id, version: 0, hash: deviceHash });
          setStatus("synced");
          return;
        }
        if (action.kind === "adopt") return markSynced(u.id, stored?.version ?? 0, deviceHash);
        if (action.kind === "download" && stored && cloudData) {
          applyCloudPortfolio(cloudData);
          return markSynced(u.id, stored.version, cloudHash);
        }
        if (action.kind === "upload") {
          const r = await push(u, device, stored?.version ?? 0);
          if (r === "conflict") continue; // someone saved meanwhile — look again
          return;
        }
        if (action.kind === "conflict" && stored && cloudData) {
          conflictRef.current = true;
          setConflict({ device, cloud: cloudData, cloudVersion: stored.version, cloudUpdatedAt: stored.updatedAt });
          setStatus("conflict");
          return;
        }
        return setStatus("offline");
      }
    } catch {
      setStatus("offline");
    } finally {
      busyRef.current = false;
    }
  }, [lostSession, markSynced, push]);

  // Who's signed in? Also surface the result of a sign-in round trip.
  useEffect(() => {
    // read the ?signin= flag once (dev runs effects twice), then tidy the URL
    if (signinRef.current === undefined) {
      const params = new URLSearchParams(window.location.search);
      signinRef.current = params.get("signin");
      if (signinRef.current) {
        params.delete("signin");
        const q = params.toString();
        window.history.replaceState(null, "", window.location.pathname + (q ? `?${q}` : "") + window.location.hash);
      }
    }
    const signin = signinRef.current;
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { enabled: false, user: null }))
      .then((j: { enabled: boolean; user: AccountUser | null }) => {
        if (cancelled) return;
        if (signin === "failed") setNotice("Sign-in didn't complete. Your portfolio on this device is unchanged — try again any time.");
        if (signin === "unavailable") setNotice("Accounts aren't turned on yet.");
        setEnabled(j.enabled);
        userRef.current = j.user;
        setUser(j.user);
        if (j.user) {
          if (signin === "ok") setNotice(`Signed in as ${j.user.email}. Your portfolio now saves to your account.`);
          void reconcile();
        }
      })
      .catch(() => !cancelled && setEnabled(false));
    return () => {
      cancelled = true;
    };
  }, [reconcile]);

  // Save local changes up (debounced); re-check on focus / reconnect.
  useEffect(() => {
    if (!user) return;
    const flush = (keepalive = false) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      const u = userRef.current;
      if (!u || conflictRef.current) return;
      const memo = loadSyncMemo();
      const device = loadDevicePortfolio();
      if (memo && memo.userId === u.id && memo.hash === portfolioHash(device)) return;
      if (!memo || memo.userId !== u.id) return void reconcile();
      void push(u, device, memo.version, keepalive).then((r) => {
        if (r === "conflict") void reconcile();
      });
    };
    const onChange = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source === "sync") return;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => flush(), DEBOUNCE_MS);
    };
    const onPageHide = () => timerRef.current && flush(true);
    const recheck = () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheckRef.current > FOCUS_RECHECK_MS) void reconcile();
    };
    const onOnline = () => void reconcile();
    window.addEventListener(DATA_CHANGED_EVENT, onChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.removeEventListener(DATA_CHANGED_EVENT, onChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", recheck);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [user, push, reconcile]);

  const resolve = useCallback(
    async (keep: "device" | "cloud") => {
      const u = userRef.current;
      const c = conflict;
      if (!u || !c) return;
      conflictRef.current = false;
      setConflict(null);
      if (keep === "cloud") {
        applyCloudPortfolio(c.cloud);
        markSynced(u.id, c.cloudVersion, portfolioHash(c.cloud));
      } else {
        const r = await push(u, loadDevicePortfolio(), c.cloudVersion);
        if (r === "conflict") void reconcile();
      }
    },
    [conflict, markSynced, push, reconcile],
  );

  const signIn = useCallback(() => {
    window.location.assign(new URL("/api/auth/google", window.location.origin).toString());
  }, []);

  const signOut = useCallback(
    async (opts?: { clearDevice?: boolean }) => {
      try {
        await fetch("/api/auth/signout", { method: "POST" });
      } catch {
        // the cookie may survive; still drop local state below
      }
      if (opts?.clearDevice) clearDevicePortfolio();
      conflictRef.current = false;
      setConflict(null);
      lostSession();
      setNotice(opts?.clearDevice ? "Signed out and removed your portfolio from this device." : "Signed out. Your portfolio stays on this device.");
    },
    [lostSession],
  );

  const deleteAccount = useCallback(async () => {
    try {
      const res = await fetch("/api/portfolio", { method: "DELETE" });
      if (!res.ok) return false;
    } catch {
      return false;
    }
    saveSyncMemo(null);
    conflictRef.current = false;
    setConflict(null);
    lostSession();
    setNotice("Your Perch account and everything saved in it were deleted. This device still has its copy.");
    return true;
  }, [lostSession]);

  const api = useMemo<CloudSyncApi>(
    () => ({ enabled, user, status, lastSyncedAt, notice, dismissNotice: () => setNotice(null), signIn, signOut, deleteAccount }),
    [enabled, user, status, lastSyncedAt, notice, signIn, signOut, deleteAccount],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {conflict && (
        <SyncConflictDialog
          device={conflict.device}
          cloud={conflict.cloud}
          cloudUpdatedAt={conflict.cloudUpdatedAt}
          email={user?.email ?? ""}
          onKeep={(k) => void resolve(k)}
        />
      )}
    </Ctx.Provider>
  );
}

export function useCloudSync(): CloudSyncApi {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCloudSync must be used inside CloudSyncProvider");
  return c;
}
