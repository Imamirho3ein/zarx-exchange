"use client";

import { useState } from "react";

import { api } from "@/lib/api";
import { humanizeError } from "@/lib/errors";
import { formatPrice, formatQty, formatTime } from "@/lib/format";
import type { Order, User } from "@/lib/types";

interface OpenOrdersProps {
  orders: Order[];
  user: User | null;
  loading: boolean;
  onCancelled: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  open: "باز",
  partial: "بخشی اجرا شده",
  filled: "اجرا شده",
  cancelled: "لغو شده",
};

export function OpenOrders({
  orders,
  user,
  loading,
  onCancelled,
}: OpenOrdersProps) {
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cancelOrder(orderId: string) {
    setError(null);
    setCancelId(orderId);
    try {
      await api(`/api/v1/orders/${orderId}`, { method: "DELETE" });
      onCancelled();
    } catch (cancelError) {
      setError(humanizeError(cancelError));
    } finally {
      setCancelId(null);
    }
  }

  return (
    <section className="panel open-orders">
      <header className="panel-head">
        <div>
          <h2>سفارش‌های باز</h2>
          <p className="panel-sub">
            {user ? `${orders.length} سفارش فعال` : "نیازمند ورود"}
          </p>
        </div>
      </header>

      {error && (
        <div className="form-error inline-error" role="alert">
          {error}
        </div>
      )}

      {!user ? (
        <p className="empty-state">برای مشاهده سفارش‌ها وارد حساب شوید.</p>
      ) : loading ? (
        <div className="skeleton-list" aria-label="در حال بارگذاری">
          <span />
          <span />
          <span />
        </div>
      ) : orders.length === 0 ? (
        <p className="empty-state">هنوز سفارش بازی ندارید.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>بازار</th>
                <th>جهت</th>
                <th>قیمت</th>
                <th>مقدار</th>
                <th>باقی‌مانده</th>
                <th>وضعیت</th>
                <th>زمان</th>
                <th aria-label="عملیات" />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="mono">{order.symbol}</td>
                  <td>
                    <span
                      className={
                        order.side === "buy"
                          ? "side-chip buy"
                          : "side-chip sell"
                      }
                    >
                      {order.side === "buy" ? "خرید" : "فروش"}
                    </span>
                  </td>
                  <td className="mono" dir="ltr">
                    {formatPrice(order.price)}
                  </td>
                  <td className="mono" dir="ltr">
                    {formatQty(order.quantity)}
                  </td>
                  <td className="mono" dir="ltr">
                    {formatQty(order.remaining)}
                  </td>
                  <td>
                    <span className="status-chip">
                      {STATUS_LABEL[order.status] ?? order.status}
                    </span>
                  </td>
                  <td className="mono muted" dir="ltr">
                    {formatTime(order.created_at)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => cancelOrder(order.id)}
                      disabled={cancelId === order.id}
                    >
                      {cancelId === order.id ? "…" : "لغو"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
