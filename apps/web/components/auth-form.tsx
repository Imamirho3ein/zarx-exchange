"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { useAuth } from "@/lib/auth-provider";
import { humanizeError } from "@/lib/errors";

type Mode = "login" | "register";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const { user, loading, login, register } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRegister = mode === "register";

  useEffect(() => {
    if (!loading && user) {
      router.replace("/trade/BTC-USDT");
    }
  }, [loading, router, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isRegister && password.length < 12) {
      setError("رمز عبور باید حداقل ۱۲ کاراکتر باشد.");
      return;
    }

    setBusy(true);
    try {
      if (isRegister) {
        await register(email, password, displayName);
      } else {
        await login(email, password);
      }
      router.push("/trade/BTC-USDT");
      router.refresh();
    } catch (submitError) {
      setError(humanizeError(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card panel">
        <div className="auth-side">
          <span className="eyebrow">ZarX Exchange</span>
          <h1>
            {isRegister
              ? "اولین حساب پیپر خود را بسازید"
              : "به ترمینال معاملات برگردید"}
          </h1>
          <p>
            موتور تطبیق Rust، دفتر سفارش زنده و دستیار هوش مصنوعی متصل به MCP —
            همه در یک محیط شبیه‌سازی امن.
          </p>
          <ul className="auth-features">
            <li>
              <span aria-hidden="true">01</span> سفارش لیمیت با تطبیق قیمت-زمان
            </li>
            <li>
              <span aria-hidden="true">02</span> تحلیل زنده بازار با ابزارهای MCP
            </li>
            <li>
              <span aria-hidden="true">03</span> بدون پول واقعی، بدون ریسک مالی
            </li>
          </ul>
          <div className="auth-side-glow" aria-hidden="true" />
        </div>

        <div className="auth-form-wrap">
          <div className="auth-form-head">
            <span className="mini-mark" aria-hidden="true">
              Z
            </span>
            <div>
              <h2>{isRegister ? "ساخت حساب" : "ورود به حساب"}</h2>
              <p className="muted small">
                {isRegister
                  ? "اطلاعات حساب پیپر خود را وارد کنید."
                  : "ایمیل و رمز عبور خود را وارد کنید."}
              </p>
            </div>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {isRegister && (
              <label className="field">
                <span>نام نمایشی</span>
                <input
                  type="text"
                  name="display_name"
                  autoComplete="nickname"
                  maxLength={64}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="مثلاً سارا"
                />
              </label>
            )}

            <label className="field">
              <span>ایمیل</span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                dir="ltr"
              />
            </label>

            <label className="field">
              <span>رمز عبور</span>
              <div className="password-wrap">
                <input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  required
                  minLength={isRegister ? 12 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••••••"
                  dir="ltr"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? "پنهان" : "نمایش"}
                </button>
              </div>
              {isRegister && (
                <small className="field-hint">
                  حداقل ۱۲ کاراکتر؛ ترکیبی از حروف، اعداد و نمادها.
                </small>
              )}
            </label>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={busy}
            >
              {busy
                ? "در حال پردازش…"
                : isRegister
                  ? "ساخت حساب پیپر"
                  : "ورود به ZarX"}
            </button>
          </form>

          <p className="auth-switch">
            {isRegister ? "حساب دارید؟" : "حساب ندارید؟"}{" "}
            <Link href={isRegister ? "/login" : "/register"}>
              {isRegister ? "وارد شوید" : "ثبت‌نام کنید"}
            </Link>
          </p>

          <p className="auth-legal">
            این محیط صرفاً شبیه‌سازی است و هیچ وجه واقعی جابه‌جا نمی‌شود.
          </p>
        </div>
      </section>
    </main>
  );
}
