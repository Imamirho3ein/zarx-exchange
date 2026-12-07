"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import { AccountSummary } from "@/components/account-summary";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { OpenOrders } from "@/components/open-orders";
import { useAuth } from "@/lib/auth-provider";
import { formatPrice, formatQty, toNumber } from "@/lib/format";
import { useAccountData } from "@/lib/hooks";
import { MARKETS } from "@/lib/symbols";
import { useMarkets } from "@/lib/use-markets";
import type { Balance } from "@/lib/types";

interface Holding {
  balance: Balance;
  price: number;
  value: number;
  color: string;
}

export function PortfolioView() {
  const { user, loading: authLoading } = useAuth();
  const [refreshToken, setRefreshToken] = useState(0);
  const { account, orders, loading, error } = useAccountData(user, refreshToken);
  const { markets } = useMarkets();
  const [cancelling, setCancelling] = useState(false);

  const refresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  const holdings = useMemo<Holding[]>(() => {
    if (!account) {
      return [];
    }

    const prices = new Map<string, number>();
    for (const market of markets) {
      const [base] = market.symbol.split("-");
      prices.set(base, toNumber(market.last_price));
    }

    return account.balances
      .map((balance) => {
        const price = balance.asset === "USDT" ? 1 : prices.get(balance.asset) ?? 0;
        const quantity = toNumber(balance.available) + toNumber(balance.locked);
        const meta = MARKETS.find((market) => market.base === balance.asset);
        return {
          balance,
          price,
          value: quantity * price,
          color: meta?.color ?? "#64748b",
        };
      })
      .sort((a, b) => b.value - a.value);
  }, [account, markets]);

  const totalValue = holdings.reduce((sum, holding) => sum + holding.value, 0);

  return (
    <div className="portfolio-page">
      <Header />

      <main className="portfolio-main">
        <header className="portfolio-heading">
          <div>
            <span className="eyebrow">Paper Portfolio</span>
            <h1>پورتفوی شبیه‌سازی‌شده</h1>
            <p className="muted">
              موجودی‌ها و سفارش‌های باز شما در موتور تطبیق ZarX. مبالغ صرفاً
              آزمایشی هستند.
            </p>
          </div>
          {user && (
            <div className="portfolio-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={refresh}
                disabled={loading || cancelling}
              >
                {loading ? "در حال به‌روزرسانی…" : "به‌روزرسانی"}
              </button>
              <Link href="/trade/BTC-USDT" className="btn btn-primary btn-sm">
                ترمینال معاملات
              </Link>
            </div>
          )}
        </header>

        {authLoading ? (
          <div className="summary-grid">
            <div className="panel skeleton-card" />
            <div className="panel skeleton-card" />
            <div className="panel skeleton-card" />
          </div>
        ) : !user ? (
          <section className="panel guest-panel">
            <span className="guest-icon" aria-hidden="true">
              ◈
            </span>
            <h2>برای دیدن پورتفوی وارد شوید</h2>
            <p className="muted">
              حساب پیپر شما در اولین ورود با موجودی آزمایشی ساخته می‌شود. هیچ
              ایمیل تأیید یا پرداختی لازم نیست.
            </p>
            <div className="guest-actions">
              <Link href="/login" className="btn btn-primary">
                ورود به حساب
              </Link>
              <Link href="/register" className="btn btn-ghost">
                ساخت حساب پیپر
              </Link>
            </div>
          </section>
        ) : error ? (
          <section className="panel guest-panel">
            <h2>دریافت اطلاعات حساب انجام نشد</h2>
            <p className="muted">{error}</p>
            <button type="button" className="btn btn-primary" onClick={refresh}>
              تلاش دوباره
            </button>
          </section>
        ) : (
          <>
            <div className="summary-grid">
              <article className="panel stat-card highlight">
                <span className="stat-label">ارزش کل تقریبی</span>
                <strong className="stat-value" dir="ltr">
                  {formatPrice(account?.total_equity_usdt ?? totalValue)}
                  <small> USDT</small>
                </strong>
                <span className="stat-foot muted">
                  بر اساس آخرین قیمت موتور تطبیق
                </span>
              </article>

              <article className="panel stat-card">
                <span className="stat-label">موجودی آزاد USDT</span>
                <strong className="stat-value" dir="ltr">
                  {formatPrice(
                    account?.balances.find((item) => item.asset === "USDT")
                      ?.available ?? 0,
                  )}
                </strong>
                <span className="stat-foot muted">
                  آماده برای ثبت سفارش جدید
                </span>
              </article>

              <article className="panel stat-card">
                <span className="stat-label">سفارش‌های باز</span>
                <strong className="stat-value" dir="ltr">
                  {orders.length}
                </strong>
                <span className="stat-foot muted">
                  در انتظار تطبیق در دفتر سفارش
                </span>
              </article>
            </div>

            <div className="portfolio-grid">
              <section className="panel allocation-panel">
                <header className="panel-head">
                  <div>
                    <h2>تخصیص دارایی</h2>
                    <p className="panel-sub">ارزش تقریبی هر دارایی به USDT</p>
                  </div>
                  <span className="depth-chip">{holdings.length} دارایی</span>
                </header>

                {holdings.length === 0 ? (
                  <p className="empty-state">دارایی‌ای برای نمایش وجود ندارد.</p>
                ) : (
                  <>
                    <div
                      className="allocation-bar"
                      role="img"
                      aria-label="نمودار تخصیص دارایی"
                    >
                      {holdings.map((holding) => {
                        const share =
                          totalValue > 0 ? (holding.value / totalValue) * 100 : 0;
                        if (share < 0.4) {
                          return null;
                        }
                        return (
                          <span
                            key={holding.balance.asset}
                            style={{
                              width: `${share}%`,
                              backgroundColor: holding.color,
                            }}
                            title={`${holding.balance.asset}: ${share.toFixed(1)}%`}
                          />
                        );
                      })}
                    </div>

                    <ul className="allocation-legend">
                      {holdings.map((holding) => {
                        const share =
                          totalValue > 0 ? (holding.value / totalValue) * 100 : 0;
                        return (
                          <li key={holding.balance.asset}>
                            <span
                              className="legend-dot"
                              style={{ backgroundColor: holding.color }}
                              aria-hidden="true"
                            />
                            <span className="legend-name">
                              {holding.balance.asset}
                            </span>
                            <span className="legend-value" dir="ltr">
                              {formatPrice(holding.value, 2)} USDT
                            </span>
                            <span className="legend-share" dir="ltr">
                              {share.toFixed(1)}%
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </section>

              <section className="panel balances-panel">
                <header className="panel-head">
                  <div>
                    <h2>موجودی دارایی‌ها</h2>
                    <p className="panel-sub">آزاد و قفل‌شده در سفارش‌ها</p>
                  </div>
                </header>

                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>دارایی</th>
                        <th>قابل استفاده</th>
                        <th>در سفارش</th>
                        <th>ارزش (USDT)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {holdings.map((holding) => (
                        <tr key={holding.balance.asset}>
                          <td>
                            <span className="asset-cell">
                              <span
                                className="coin-dot"
                                style={{ backgroundColor: holding.color }}
                                aria-hidden="true"
                              >
                                {holding.balance.asset.slice(0, 1)}
                              </span>
                              <strong>{holding.balance.asset}</strong>
                            </span>
                          </td>
                          <td className="mono" dir="ltr">
                            {formatQty(holding.balance.available)}
                          </td>
                          <td className="mono" dir="ltr">
                            {formatQty(holding.balance.locked)}
                          </td>
                          <td className="mono" dir="ltr">
                            {formatPrice(holding.value, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <div className="portfolio-orders">
              <OpenOrders
                orders={orders}
                user={user}
                loading={loading}
                onCancelled={() => {
                  setCancelling(true);
                  refresh();
                  window.setTimeout(() => setCancelling(false), 700);
                }}
              />
            </div>

            <section className="portfolio-note panel">
              <div>
                <h2>راهنمای پورتفوی</h2>
                <p>
                  ارزش کل با آخرین معامله هر بازار محاسبه می‌شود؛ بنابراین با
                  تغییر قیمت‌ها نوسان می‌کند. مبلغ قفل‌شده همان مقدار رزرو‌شده
                  برای سفارش‌های باز است و پس از لغو سفارش آزاد می‌شود.
                </p>
              </div>
              <Link href="/trade/BTC-USDT" className="btn btn-ghost btn-sm">
                معامله کنید
              </Link>
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
