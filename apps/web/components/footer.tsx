import Link from "next/link";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div>
          <strong>ZarX Exchange</strong>
          <p>
            محیط پیپرتریدینگ برای آزمایش معماری صرافی. هیچ دارایی واقعی جابه‌جا
            نمی‌شود و هیچ‌کدام از قیمت‌ها بازار واقعی نیستند.
          </p>
        </div>
        <nav className="footer-nav" aria-label="پیوندهای پاورقی">
          <Link href="/trade/BTC-USDT">ترمینال</Link>
          <Link href="/portfolio">پورتفوی</Link>
          <Link href="/login">ورود</Link>
        </nav>
      </div>
    </footer>
  );
}
