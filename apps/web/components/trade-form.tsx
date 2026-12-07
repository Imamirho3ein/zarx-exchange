"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import { api } from "@/lib/api";
import { humanizeError } from "@/lib/errors";
import {
  cleanDecimal,
  formatPrice,
  formatQty,
  quantityString,
  shortId,
  toNumber,
} from "@/lib/format";
import { splitSymbol } from "@/lib/symbols";
import type {
  Account,
  Market,
  PlaceOrderResponse,
  PriceSelection,
  Side,
  User,
} from "@/lib/types";

interface TradeFormProps {
  symbol: string;
  market: Market | null;
  account: Account | null;
  user: User | null;
  selection: PriceSelection | null;
  onPlaced: () => void;
}

const RATIOS = [
  { label: "۲۵٪", value: 0.25 },
  { label: "۵۰٪", value: 0.5 },
  { label: "۷۵٪", value: 0.75 },
  { label: "۱۰۰٪", value: 1 },
];

export function TradeForm({
  symbol,
  market,
  account,
  user,
  selection,
  onPlaced,
}: TradeFormProps) {
  const router = useRouter();
  const { base, quote } = splitSymbol(symbol);

  const [side, setSide] = useState<Side>("buy");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initializedFor = useRef<string | null>(null);

  const balanceAsset = side === "buy" ? quote : base;
  const balanceEntry = account?.balances.find(
    (balance) => balance.asset === balanceAsset,
  );
  const available = toNumber(balanceEntry?.available);
  const numericPrice = toNumber(price);
  const numericQuantity = toNumber(quantity);
  const total = numericPrice * numericQuantity;
  const validPrice = numericPrice > 0;
  const validQuantity = numericQuantity > 0;

  useEffect(() => {
    setPrice("");
    setQuantity("");
    setMessage(null);
    setError(null);
  }, [symbol]);

  useEffect(() => {
    if (
      initializedFor.current !== symbol &&
      market?.last_price
    ) {
      initializedFor.current = symbol;
      setPrice(market.last_price);
    }
  }, [market?.last_price, symbol]);

  useEffect(() => {
    if (selection) {
      setSide(selection.side);
      setPrice(selection.price);
      setMessage(null);
      setError(null);
    }
  }, [selection]);

  function switchSide(nextSide: Side) {
    setSide(nextSide);
    setMessage(null);
    setError(null);

    const candidate =
      nextSide === "buy"
        ? market?.best_ask ?? market?.last_price
        : market?.best_bid ?? market?.last_price;

    if (candidate) {
      setPrice(candidate);
    }
  }

  function applyRatio(ratio: number) {
    if (!validPrice || available <= 0) {
      return;
    }

    if (side === "buy") {
      const maxQuantity = Math.floor((available * ratio) / numericPrice * 1e8) / 1e8;
      setQuantity(quantityString(maxQuantity));
    } else {
      setQuantity(quantityString(available * ratio));
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);

    if (!user) {
      router.push("/login");
      return;
    }

    if (!validPrice || !validQuantity) {
      setError("قیمت و مقدار سفارش باید بزرگ‌تر از صفر باشند.");
      return;
    }

    if (total < 1) {
      setError("حداقل ارزش هر سفارش ۱ USDT است.");
      return;
    }

    if (side === "buy" && total > available + 1e-9) {
      setError(`موجودی ${quote} کافی نیست.`);
      return;
    }

    if (side === "sell" && numericQuantity > available + 1e-9) {
      setError(`موجودی ${base} کافی نیست.`);
      return;
    }

    const normalizedPrice = price.endsWith(".") ? price.slice(0, -1) : price;
    const normalizedQuantity = quantity.endsWith(".")
      ? quantity.slice(0, -1)
      : quantity;

    setBusy(true);
    try {
      const response = await api<PlaceOrderResponse>("/api/v1/orders", {
        method: "POST",
        body: JSON.stringify({
          symbol,
          side,
          type: "limit",
          price: normalizedPrice,
          quantity: normalizedQuantity,
        }),
      });

      const statusMessage =
        response.order.status === "filled"
          ? "سفارش به‌طور کامل اجرا شد."
          : response.order.status === "partial"
            ? "سفارش ثبت شد و بخشی از آن اجرا شد."
            : "سفارش در دفتر سفارش ثبت شد.";

      setMessage(
        `${statusMessage} شناسه: ${shortId(response.order.id)}`,
      );
      setQuantity("");
      onPlaced();
    } catch (submitError) {
      setError(humanizeError(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel trade-form-panel">
      <header className="panel-head">
        <div>
          <h2>ثبت سفارش</h2>
          <p className="panel-sub">سفارش لیمیت · تطبیق آنی</p>
        </div>
        <span className="paper-chip">Paper</span>
      </header>

      {!user && (
        <div className="trade-login-banner">
          <span>برای ثبت سفارش وارد حساب شوید.</span>
          <Link href="/login" className="btn btn-primary btn-xs">
            ورود
          </Link>
        </div>
      )}

      <div className="side-tabs" role="tablist" aria-label="جهت سفارش">
        <button
          type="button"
          role="tab"
          aria-selected={side === "buy"}
          className={side === "buy" ? "side-tab buy active" : "side-tab buy"}
          onClick={() => switchSide("buy")}
        >
          خرید {base}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={side === "sell"}
          className={side === "sell" ? "side-tab sell active" : "side-tab sell"}
          onClick={() => switchSide("sell")}
        >
          فروش {base}
        </button>
      </div>

      <form className="order-form" onSubmit={handleSubmit}>
        <div className="order-form-grid">
          <label className="field">
            <span>قیمت (USDT)</span>
            <input
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(cleanDecimal(event.target.value))}
              placeholder="0.00"
              dir="ltr"
              required
            />
          </label>

          <label className="field">
            <span>مقدار ({base})</span>
            <input
              inputMode="decimal"
              value={quantity}
              onChange={(event) =>
                setQuantity(cleanDecimal(event.target.value))
              }
              placeholder="0.000000"
              dir="ltr"
              required
            />
          </label>
        </div>

        <div className="order-meta">
          <div>
            <span className="muted small">موجودی قابل استفاده</span>
            <strong dir="ltr">
              {formatQty(available)} {balanceAsset}
            </strong>
          </div>
          <div className="order-total">
            <span className="muted small">ارزش تقریبی</span>
            <strong dir="ltr">
              {validPrice && validQuantity ? `${formatPrice(total)} USDT` : "—"}
            </strong>
          </div>
        </div>

        <div className="ratio-row">
          {RATIOS.map((ratio) => (
            <button
              type="button"
              key={ratio.value}
              className="ratio-button"
              onClick={() => applyRatio(ratio.value)}
              disabled={!validPrice || available <= 0}
            >
              {ratio.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className="form-success" role="status">
            {message}
          </div>
        )}

        <button
          type="submit"
          className={
            side === "buy"
              ? "btn btn-buy btn-block"
              : "btn btn-sell btn-block"
          }
          disabled={busy}
        >
          {busy
            ? "در حال ارسال…"
            : side === "buy"
              ? `خرید ${base}`
              : `فروش ${base}`}
        </button>

        <p className="form-footnote">
          سفارش با قیمت بهتر از لیمیت شما، در قیمت بهترین سفارش مقابل اجرا
          می‌شود. کارمزد در MVP صفر است.
        </p>
      </form>
    </section>
  );
}
