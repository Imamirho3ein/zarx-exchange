"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "./api";
import type {
  Account,
  Market,
  Order,
  OrderBook,
  Trade,
  User,
  WsSnapshot,
} from "./types";

type StreamStatus = "connecting" | "live" | "offline";

function wsBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.replace(/\/+$/, "");
  if (configured) {
    return configured;
  }
  if (typeof window === "undefined") {
    return "";
  }
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${window.location.hostname}:8080`;
}

export function useMarketStream(symbol: string) {
  const [orderbook, setOrderbook] = useState<OrderBook | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [status, setStatus] = useState<StreamStatus>("connecting");
  const [refreshToken, setRefreshToken] = useState(0);

  const refresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    async function loadSnapshot() {
      try {
        const [book, tradeData, marketData] = await Promise.all([
          api<OrderBook>(`/api/v1/orderbook/${symbol}?depth=15`),
          api<Trade[]>(`/api/v1/trades/${symbol}?limit=30`),
          api<Market[]>("/api/v1/markets"),
        ]);
        if (!disposed) {
          setOrderbook(book);
          setTrades(tradeData);
          setMarkets(marketData);
        }
      } catch {
        if (!disposed) {
          setStatus("offline");
        }
      }
    }

    function stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function startPolling() {
      if (pollTimer || disposed) {
        return;
      }
      pollTimer = setInterval(loadSnapshot, 4000);
    }

    function scheduleReconnect() {
      if (disposed || reconnectTimer) {
        return;
      }
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, 2200);
    }

    function connect() {
      if (disposed) {
        return;
      }

      setStatus("connecting");

      try {
        const base = wsBaseUrl();
        socket = new WebSocket(
          `${base}/ws?symbol=${encodeURIComponent(symbol)}`,
        );

        socket.onopen = () => {
          if (!disposed) {
            stopPolling();
            setStatus("live");
          }
        };

        socket.onmessage = (event) => {
          if (disposed) {
            return;
          }
          try {
            const snapshot = JSON.parse(event.data) as WsSnapshot;
            if (snapshot.type === "snapshot" && snapshot.symbol === symbol) {
              setOrderbook(snapshot.orderbook);
              setTrades(snapshot.trades);
              setMarkets(snapshot.markets);
              setStatus("live");
            }
          } catch {
            // Ignore malformed frames; the next snapshot will recover.
          }
        };

        socket.onerror = () => {
          socket?.close();
        };

        socket.onclose = () => {
          if (!disposed) {
            setStatus("offline");
            startPolling();
            scheduleReconnect();
          }
        };
      } catch {
        setStatus("offline");
        startPolling();
        scheduleReconnect();
      }
    }

    void loadSnapshot();
    connect();

    return () => {
      disposed = true;
      stopPolling();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  }, [symbol, refreshToken]);

  return { orderbook, trades, markets, status, refresh };
}

export function useAccountData(user: User | null, refreshToken: number) {
  const [account, setAccount] = useState<Account | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setAccount(null);
      setOrders([]);
      setError(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      api<Account>("/api/v1/account"),
      api<Order[]>("/api/v1/orders"),
    ])
      .then(([accountData, orderData]) => {
        if (active) {
          setAccount(accountData);
          setOrders(orderData);
        }
      })
      .catch(() => {
        if (active) {
          setError("دریافت اطلاعات حساب انجام نشد.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [user, refreshToken]);

  return { account, orders, loading, error };
}
