"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { useAuth } from "@/lib/auth-provider";
import { Logo } from "./logo";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();

  async function handleLogout() {
    await logout();
    router.push("/trade/BTC-USDT");
    router.refresh();
  }

  const isMarkets = pathname.startsWith("/trade");
  const isPortfolio = pathname.startsWith("/portfolio");

  return (
    <header className="site-header">
      <div className="header-inner">
        <div className="brand-group">
          <Logo />
          <span className="paper-chip">Paper</span>
        </div>

        <nav className="main-nav" aria-label="ناوبری اصلی">
          <Link
            href="/trade/BTC-USDT"
            className={isMarkets ? "nav-link active" : "nav-link"}
          >
            بازارها
          </Link>
          <Link
            href="/portfolio"
            className={isPortfolio ? "nav-link active" : "nav-link"}
          >
            پورتفوی
          </Link>
        </nav>

        <div className="header-auth">
          {loading ? (
            <span className="auth-skeleton" aria-label="در حال بارگذاری حساب" />
          ) : user ? (
            <>
              <div className="user-chip">
                <span className="avatar" aria-hidden="true">
                  {(user.display_name || user.email).slice(0, 1).toUpperCase()}
                </span>
                <span className="user-meta">
                  <strong>{user.display_name || user.email.split("@")[0]}</strong>
                  <small>{user.email}</small>
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleLogout}
              >
                خروج
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">
                ورود
              </Link>
              <Link href="/register" className="btn btn-primary btn-sm">
                ثبت‌نام
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
