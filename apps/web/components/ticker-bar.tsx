import {
  formatCompact,
  formatPercent,
  formatPrice,
  toNumber,
} from "@/lib/format";
import { getMarketMeta } from "@/lib/symbols";
import type { Market } from "@/lib/types";

interface TickerBarProps {
  market: Market | null;
  symbol: string;
  status: "connecting" | "live" | "offline";
}

export function TickerBar({ market, symbol, status }: TickerBarProps) {
  const meta = getMarketMeta(symbol);
  const change = toNumber(market?.change_24h);
  const positive = change >= 0;

  const statusLabel =
    status === "live" ? "زنده" : status === "connecting" ? "اتصال…" : "آفلاین";

  return (
    <section className="panel ticker">
      <div className="ticker-primary">
        <div className="ticker-identity">
          <span
            className="coin-dot coin-dot-lg"
            style={{ backgroundColor: meta.color }}
            aria-hidden="true"
          >
            {meta.base.slice(0, 1)}
          </span>
          <div>
            <h1 className="ticker-symbol">
              {meta.base}
              <span>/{meta.quote}</span>
            </h1>
            <p className="muted small">{meta.name}</p>
          </div>
        </div>

        <div className="ticker-price">
          <span className={positive ? "price-main positive" : "price-main negative"}>
            {formatPrice(market?.last_price)}
          </span>
          <span
            className={
              positive ? "change-pill positive-soft" : "change-pill negative-soft"
            }
          >
            {formatPercent(market?.change_24h)}
          </span>
        </div>

        <span className={`stream-status ${status}`}>
          <span className="status-dot" aria-hidden="true" />
          {statusLabel}
        </span>
      </div>

      <dl className="ticker-stats">
        <div>
          <dt>بهترین خرید</dt>
          <dd className="positive">{formatPrice(market?.best_bid)}</dd>
        </div>
        <div>
          <dt>بهترین فروش</dt>
          <dd className="negative">{formatPrice(market?.best_ask)}</dd>
        </div>
        <div>
          <dt>اسپرد</dt>
          <dd>{formatPrice(market?.spread)}</dd>
        </div>
        <div>
          <dt>سقف ۲۴ ساعت</dt>
          <dd>{formatPrice(market?.high_24h)}</dd>
        </div>
        <div>
          <dt>کف ۲۴ ساعت</dt>
          <dd>{formatPrice(market?.low_24h)}</dd>
        </div>
        <div>
          <dt>حجم ۲۴ ساعت</dt>
          <dd>{formatCompact(market?.volume_24h)} USDT</dd>
        </div>
      </dl>
    </section>
  );
}
