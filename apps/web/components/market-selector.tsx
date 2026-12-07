import Link from "next/link";

import { MARKETS } from "@/lib/symbols";

export function MarketSelector({ current }: { current: string }) {
  return (
    <nav className="market-selector" aria-label="بازارهای معاملاتی">
      {MARKETS.map((market) => {
        const active = market.symbol === current;
        return (
          <Link
            key={market.symbol}
            href={`/trade/${market.symbol}`}
            className={active ? "market-tab active" : "market-tab"}
            aria-current={active ? "page" : undefined}
          >
            <span
              className="coin-dot"
              style={{ backgroundColor: market.color }}
              aria-hidden="true"
            >
              {market.base.slice(0, 1)}
            </span>
            <span className="market-tab-text">
              <strong>
                {market.base}/{market.quote}
              </strong>
              <small>{market.name}</small>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
