"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "./api";

import type { Market } from "./types";

/**
 * Polls public markets for lightweight pages (portfolio, market overview).
 * The trading terminal uses the WebSocket stream instead.
 */
export function useMarkets(intervalMs = 8000) {
  const [markets, setMarkets] = useState<Market[]>([]);
  const [error, setError] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await api<Market[]>("/api/v1/markets", { signal });
      setMarkets(data);
      setError(false);
    } catch {
      if (!signal?.aborted) {
        setError(true);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);

    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) {
        return;
      }
      void load();
    }, intervalMs);

    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [intervalMs, load]);

  return { markets, error, reload: load };
}
