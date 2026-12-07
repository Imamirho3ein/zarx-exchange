"use client";

import { useMemo } from "react";

import { formatPrice, formatQty, toNumber } from "@/lib/format";
import { splitSymbol } from "@/lib/symbols";
import type { OrderBook, Side } from "@/lib/types";

interface OrderBookProps {
  orderBook: OrderBook | null;
  symbol: string;
  onSelectPrice: (price: string, side: Side) => void;
}

interface PreparedLevel {
  price: string;
  quantity: string;
  total: number;
  width: number;
}

export function OrderBook({
  orderBook,
  symbol,
  onSelectPrice,
}: OrderBookProps) {
  const { base } = splitSymbol(symbol);

  const prepared = useMemo(() => {
    const asks = orderBook?.asks.slice(0, 12) ?? [];
    const bids = orderBook?.bids.slice(0, 12) ?? [];

    let askCumulative = 0;
    const askRows = asks.map((level) => {
      askCumulative += toNumber(level.quantity);
      return { ...level, total: askCumulative };
    });

    let bidCumulative = 0;
    const bidRows = bids.map((level) => {
      bidCumulative += toNumber(level.quantity);
      return { ...level, total: bidCumulative };
    });

    const maxTotal = Math.max(
      askCumulative,
      bidCumulative,
      Number.EPSILON,
    );

    const withWidth = (level: {
      price: string;
      quantity: string;
      total: number;
    }): PreparedLevel => ({
      ...level,
      width: Math.min(100, (level.total / maxTotal) * 100),
    });

    return {
      asks: askRows.map(withWidth).reverse(),
      bids: bidRows.map(withWidth),
      bestAsk: asks[0] ? toNumber(asks[0].price) : null,
      bestBid: bids[0] ? toNumber(bids[0].price) : null,
    };
  }, [orderBook]);

  const spread =
    prepared.bestAsk !== null && prepared.bestBid !== null
      ? prepared.bestAsk - prepared.bestBid
      : null;
  const mid =
    prepared.bestAsk !== null && prepared.bestBid !== null
      ? (prepared.bestAsk + prepared.bestBid) / 2
      : null;
  const spreadBps =
    spread !== null && mid && mid > 0 ? (spread / mid) * 10000 : null;

  return (
    <section className="panel order-book">
      <header className="panel-head">
        <div>
          <h2>دفتر سفارش</h2>
          <p className="panel-sub">تطبیق قیمت–زمان</p>
        </div>
        <span className="depth-chip">۱۲ سطح</span>
      </header>

      <div className="book-head" aria-hidden="true">
        <span>قیمت (USDT)</span>
        <span>مقدار ({base})</span>
        <span>جمع</span>
      </div>

      <div className="book-side asks">
        {prepared.asks.length === 0 && (
          <p className="book-empty">نقدینگی فروش در دسترس نیست.</p>
        )}
        {prepared.asks.map((level) => (
          <button
            type="button"
            key={`ask-${level.price}`}
            className="book-row ask"
            onClick={() => onSelectPrice(level.price, "buy")}
            title="انتخاب قیمت برای خرید"
          >
            <span className="book-bar" style={{ width: `${level.width}%` }} />
            <span className="book-price negative">{formatPrice(level.price)}</span>
            <span className="book-qty">{formatQty(level.quantity)}</span>
            <span className="book-total">{formatQty(level.total)}</span>
          </button>
        ))}
      </div>

      <div className="book-spread">
        <span className="spread-price">
          {prepared.bestAsk !== null && prepared.bestBid !== null
            ? formatPrice(mid)
            : "—"}
        </span>
        <span className="spread-meta">
          اسپرد {spread !== null ? formatPrice(spread) : "—"}
          {spreadBps !== null ? ` · ${spreadBps.toFixed(1)} bps` : ""}
        </span>
      </div>

      <div className="book-side bids">
        {prepared.bids.length === 0 && (
          <p className="book-empty">نقدینگی خرید در دسترس نیست.</p>
        )}
        {prepared.bids.map((level) => (
          <button
            type="button"
            key={`bid-${level.price}`}
            className="book-row bid"
            onClick={() => onSelectPrice(level.price, "sell")}
            title="انتخاب قیمت برای فروش"
          >
            <span className="book-bar" style={{ width: `${level.width}%` }} />
            <span className="book-price positive">{formatPrice(level.price)}</span>
            <span className="book-qty">{formatQty(level.quantity)}</span>
            <span className="book-total">{formatQty(level.total)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
