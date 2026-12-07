import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <div className="not-found-card panel">
        <span className="eyebrow">۴۰۴</span>
        <h1>این بازار پیدا نشد</h1>
        <p className="muted">
          آدرس واردشده معتبر نیست. یکی از بازارهای فعال ZarX را انتخاب کنید.
        </p>
        <Link href="/trade/BTC-USDT" className="btn btn-primary">
          بازگشت به ترمینال
        </Link>
      </div>
    </main>
  );
}
