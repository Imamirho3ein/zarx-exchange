"use client";

import { useCallback, useEffect, useState } from "react";

import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { AIChat } from "@/components/ai-chat";
import { AccountSummary } from "@/components/account-summary";
import { MarketSelector } from "@/components/market-selector";
import { OpenOrders } from "@/components/open-orders";
import { OrderBook } from "@/components/order-book";
import { PriceChart } from "@/components/price-chart";
import { TickerBar } from "@/components/ticker-bar";
import { TradeForm } from "@/components/trade-form";
import { TradesTable } from "@/components/trades-table";
import { useAuth } from "@/lib/auth-provider";
import { useAccountData, useMarketStream } from "@/lib/hooks";
import type { PriceSelection, Side } from "@/lib/types";

export function TradeTerminal({ symbol }: { symbol: string }) {
  const { user } = useAuth();
  const { orderbook, trades, markets, status, refresh: refreshStream } =
    useMarketStream(symbol);
  const [refreshToken, setRefreshToken] = useState(0);
  const { account, orders, loading } = useAccountData(user, refreshToken);
  const [selection, setSelection] = useState<PriceSelection | null>(null);

  const market = markets.find((item) => item.symbol === symbol) ?? null;

  const refreshAccount = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  const refreshAll = useCallback(() => {
    refreshAccount();
    refreshStream();
  }, [refreshAccount, refreshStream]);

  const selectPrice = useCallback((price: string, side: Side) => {
    setSelection({ price, side, nonce: Date.now() });
  }, []);

  useEffect(() => {
    setSelection(null);
  }, [symbol]);

  return (
    <div className="terminal-page">
      <Header />

      <main className="terminal-main">
        <div className="terminal-top">
          <MarketSelector current={symbol} />
          <div className="terminal-note">
            <span className="pulse-dot" aria-hidden="true" />
            محیط شبیه‌سازی · بدون پول واقعی
          </div>
        </div>

        <TickerBar market={market} symbol={symbol} status={status} />

        <div className="terminal-grid">
          <OrderBook
            orderBook={orderbook}
            symbol={symbol}
            onSelectPrice={selectPrice}
          />

          <div className="terminal-center">
            <PriceChart trades={trades} symbol={symbol} />
            <OpenOrders
              orders={orders}
              user={user}
              loading={loading}
              onCancelled={refreshAccount}
            />
          </div>

          <div className="terminal-side">
            <TradeForm
              symbol={symbol}
              market={market}
              account={account}
              user={user}
              selection={selection}
              onPlaced={refreshAll}
            />
            <AccountSummary account={account} user={user} loading={loading} />
          </div>
        </div>

        <div className="terminal-bottom">
          <TradesTable trades={trades} />
          <section className="panel how-it-works">
            <header className="panel-head">
              <div>
                <h2>چطور کار می‌کند؟</h2>
                <p className="panel-sub">معماری ZarX در یک نگاه</p>
              </div>
            </header>
            <ol className="architecture-list">
              <li>
                <span className="arch-index">01</span>
                <div>
                  <strong>درخواست امن</strong>
                  <p>
                    مرورگر فقط با کوکی HttpOnly و از طریق گیت‌وی Go صحبت می‌کند؛
                    محدودیت نرخ و بررسی Origin فعال است.
                  </p>
                </div>
              </li>
              <li>
                <span className="arch-index">02</span>
                <div>
                  <strong>تطبیق در Rust</strong>
                  <p>
                    موتور درون‌حافظه‌ای با اولویت قیمت–زمان، سفارش‌های لیمیت را
                    تطبیق می‌دهد و موجودی پیپر را نگه می‌دارد.
                  </p>
                </div>
              </li>
              <li>
                <span className="arch-index">03</span>
                <div>
                  <strong>تحلیل با MCP</strong>
                  <p>
                    دستیار AI فقط از طریق ابزارهای read-only پروتکل MCP داده
                    می‌خواند و هرگز سفارش اجرا نمی‌کند.
                  </p>
                </div>
              </li>
            </ol>
            <p className="architecture-note">
              کارمزد در MVP صفر است. داده‌ها با ری‌استارت موتور بازنشانی می‌شوند.
            </p>
          </section>
        </div>

        <p className="risk-strip">
          ⚠️ ZarX یک پروژه نمایشی است. هیچ تحلیل یا قیمتی توصیه سرمایه‌گذاری
          نیست و این محیط قابلیت استفاده با دارایی واقعی را ندارد.
        </p>
      </main>

      <Footer />
      <AIChat symbol={symbol} />
    </div>
  );
}
