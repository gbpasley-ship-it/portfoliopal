"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Options {
  /** poll interval in ms; omit to fetch once */
  refreshMs?: number;
}

export interface JsonState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Minimal fetch-JSON hook with optional polling. `url === null` = idle.
 * Only the latest request counts: a new one (url change, reload, poll) or
 * unmounting aborts the one in flight, so the server stops spending
 * rate-limited vendor budget on answers nobody is waiting for.
 */
export function useJson<T>(url: string | null, opts: Options = {}): JsonState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(url));
  const inflight = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    inflight.current?.abort();
    if (!url) {
      inflight.current = null;
      setData(null);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    inflight.current = ctrl;
    try {
      setLoading(true);
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const json = (await res.json()) as T;
      if (ctrl.signal.aborted) return;
      setData(json);
      setError(null);
    } catch (e) {
      if (ctrl.signal.aborted) return; // superseded — not an error
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      if (inflight.current === ctrl) {
        inflight.current = null;
        setLoading(false);
      }
    }
  }, [url]);

  useEffect(() => {
    load();
  }, [load]);

  // Abort whatever is still in flight when the component goes away.
  useEffect(() => () => inflight.current?.abort(), []);

  // Polls and retries never cut short a request that's still waiting (it may
  // be queued for rate-limit budget); only a new url replaces one.
  const refresh = useCallback(() => {
    if (!inflight.current) void load();
  }, [load]);

  useEffect(() => {
    if (!opts.refreshMs || !url) return;
    const id = setInterval(refresh, opts.refreshMs);
    return () => clearInterval(id);
  }, [refresh, opts.refreshMs, url]);

  return { data, error, loading, reload: refresh };
}
