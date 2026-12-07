import Link from "next/link";

import { formatPrice, formatQty, toNumber } from "@/lib/format";
import { MARKETS } from "@/lib/symbols";
import type { Account, User } from "@/lib/types";

interface AccountSummaryProps {
  account: Account | null;
  user: User | null;
  loading: boolean;
}

export function AccountSummary({
  account,
  user,
  loading,
}: AccountSummaryProps) {
  return (
    <section className="panel account-summary">
      <header className="panel-head">
        <div>
          <h2>حساب پیپر</h2>
          <p className="panel-sub">دارایی‌های شبیه‌سازی‌شده</p>
        </div>
        <Link href="/portfolio" className="panel-link">
          جزئیات
        </Link>
      </header>

      {!user ? (
        <div className="account-guest">
          <p>برای دیدن موجودی و پورتفوی خود وارد شوید.</p>
          <Link href="/login" className="btn btn-primary btn-sm">
            ورود به حساب
          </Link>
        </div>
      ) : loading ? (
        <div className="skeleton-list" aria-label="در حال بارگذاری">
          <span />
          <span />
          <span />
        </div>
      ) : account ? (
        <>
          <div className="equity-block">
            <span className="muted small">ارزش کل تقریبی</span>
            <strong className="equity-value" dir="ltr">
              {formatPrice(account.total_equity_usdt)}
              <small> USDT</small>
            </strong>
          </div>

          <div className="balance-list">
            {account.balances
              .slice()
              .sort((a, b) => {
                if (a.asset === "USDT") return -1;
                if (b.asset === "USDT") return 1;
                return a.asset.localeCompare(b.asset);
              })
              .map((balance) => {
                const meta = MARKETS.find(
                  (market) => market.base === balance.asset,
                );
                const locked = toNumber(balance.locked);
                return (
                  <div className="balance-row" key={balance.asset}>
                    <span
                      className="coin-dot"
                      style={{ backgroundColor: meta?.color ?? "#475569" }}
                      aria-hidden="true"
                    >
                      {balance.asset.slice(0, 1)}
                    </span>
                    <span className="balance-asset">
                      <strong>{balance.asset}</strong>
                      {locked > 0 ? (
                        <small>در سفارش: {formatQty(balance.locked)}</small>
                      ) : (
                        <small>آزاد</small>
                      )}
                    </span>
                    <span className="balance-amount" dir="ltr">
                      {formatQty(balance.available)}
                    </span>
                  </div>
                );
              })}
          </div>
        </>
      ) : (
        <p className="empty-state">اطلاعات حساب در دسترس نیست.</p>
      )}
    </section>
  );
}
