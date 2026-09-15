"use client";

import { useCallback, useEffect, useState } from "react";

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

/** Minimal fetch-JSON hook with optional polling. `url === null` = idle. */
export function useJson<T>(url: string | null, opts: Options = {}): JsonState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(url));

  const load = useCallback(async () => {
    if (!url) {
      setData(null);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const json = (await res.json()) as T;
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!opts.refreshMs || !url) return;
    const id = setInterval(load, opts.refreshMs);
    return () => clearInterval(id);
  }, [load, opts.refreshMs, url]);

  return { data, error, loading, reload: load };
}
