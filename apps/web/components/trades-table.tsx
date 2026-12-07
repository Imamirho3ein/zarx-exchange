import { formatPrice, formatQty, formatTime } from "@/lib/format";
import type { Trade } from "@/lib/types";

export function TradesTable({ trades }: { trades: Trade[] }) {
  const rows = trades.slice(0, 28);

  return (
    <section className="panel trades-panel">
      <header className="panel-head">
        <div>
          <h2>معاملات اخیر</h2>
          <p className="panel-sub">آخرین تطبیق‌های انجام‌شده</p>
        </div>
        <span className="depth-chip">{rows.length}</span>
      </header>

      <div className="trade-table-head" aria-hidden="true">
        <span>قیمت</span>
        <span>مقدار</span>
        <span>جهت</span>
        <span>زمان</span>
      </div>

      <div className="trade-table-body">
        {rows.length === 0 ? (
          <p className="empty-state">معامله‌ای ثبت نشده است.</p>
        ) : (
          rows.map((trade) => (
            <div className="trade-row" key={trade.id}>
              <span
                className={
                  trade.side === "buy"
                    ? "trade-price positive"
                    : "trade-price negative"
                }
                dir="ltr"
              >
                {formatPrice(trade.price)}
              </span>
              <span className="mono" dir="ltr">
                {formatQty(trade.quantity)}
              </span>
              <span
                className={
                  trade.side === "buy" ? "side-chip buy" : "side-chip sell"
                }
              >
                {trade.side === "buy" ? "خرید" : "فروش"}
              </span>
              <span className="muted mono" dir="ltr">
                {formatTime(trade.timestamp)}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
