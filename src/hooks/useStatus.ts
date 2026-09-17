"use client";

import { useEffect, useState } from "react";
import type { StatusResponse } from "@/lib/api-types";

/**
 * Fetches the data-source status once and caches the promise module-wide, so
 * every DemoBadge/footer shares a single request. Tells the UI whether prices
 * and news are live vs. simulated.
 */
let cache: Promise<StatusResponse> | null = null;

function loadStatus(): Promise<StatusResponse> {
  if (!cache) {
    cache = fetch("/api/status")
      .then((r) => r.json() as Promise<StatusResponse>)
      .catch(() => ({
        provider: "unknown",
        pricesLive: false,
        newsLive: false,
        demo: true,
        assistantConfigured: false,
      }));
  }
  return cache;
}

export function useStatus(): StatusResponse | null {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  useEffect(() => {
    let alive = true;
    loadStatus().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
