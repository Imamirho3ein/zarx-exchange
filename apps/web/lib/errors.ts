import { ApiError } from "./api";

const MESSAGES: Record<string, string> = {
  BAD_REQUEST: "درخواست معتبر نیست.",
  VALIDATION_ERROR: "اطلاعات واردشده معتبر نیست.",
  INVALID_CREDENTIALS: "ایمیل یا رمز عبور اشتباه است.",
  EMAIL_TAKEN: "این ایمیل قبلاً ثبت شده است.",
  UNAUTHORIZED: "برای انجام این کار باید وارد حساب شوید.",
  FORBIDDEN: "این درخواست مجاز نیست.",
  RATE_LIMITED: "تلاش‌های بیش از حد؛ کمی بعد دوباره تلاش کنید.",
  INSUFFICIENT_FUNDS: "موجودی کافی برای این سفارش نیست.",
  MARKET_ORDER_UNSUPPORTED: "در نسخه MVP فقط سفارش لیمیت پشتیبانی می‌شود.",
  INVALID_ORDER: "قیمت یا مقدار سفارش معتبر نیست.",
  INVALID_ORDER_ID: "شناسه سفارش معتبر نیست.",
  INVALID_SYMBOL: "بازار انتخاب‌شده معتبر نیست.",
  NOT_FOUND: "موردی پیدا نشد.",
  UPSTREAM_UNAVAILABLE: "موتور معاملات در دسترس نیست. کمی بعد تلاش کنید.",
  PAYLOAD_TOO_LARGE: "حجم درخواست بیش از حد مجاز است.",
  INTERNAL: "خطای داخلی سرور. کمی بعد تلاش کنید.",
  SERVICE_UNAVAILABLE: "سرویس موقتاً در دسترس نیست.",
  AI_UNAVAILABLE: "دستیار هوشمند موقتاً در دسترس نیست. کمی بعد تلاش کنید.",
  AI_TIMEOUT: "تحلیل دستیار بیش از حد طول کشید. دوباره تلاش کنید.",
  AI_RATE_LIMITED: "تعداد درخواست‌های دستیار زیاد بود؛ یک دقیقه بعد تلاش کنید.",
};

export function humanizeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return MESSAGES.RATE_LIMITED;
    }
    if (error.status >= 500) {
      return MESSAGES.SERVICE_UNAVAILABLE;
    }
    if (error.code && MESSAGES[error.code]) {
      return MESSAGES[error.code];
    }
    return error.message || "خطای نامشخص رخ داد.";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "خطای نامشخص رخ داد.";
}
