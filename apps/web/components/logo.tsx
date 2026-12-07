import Link from "next/link";

export function Logo() {
  return (
    <Link href="/trade/BTC-USDT" className="brand" aria-label="ZarX Exchange">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" role="presentation">
          <defs>
            <linearGradient id="brand-gradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#22d3ee" />
              <stop offset="1" stopColor="#8b5cf6" />
            </linearGradient>
          </defs>
          <rect width="32" height="32" rx="9" fill="#070b14" />
          <path
            d="M8.5 9h16L14 16h10L10 25l4.5-7.5H8.5z"
            fill="url(#brand-gradient)"
          />
        </svg>
      </span>
      <span className="brand-name">
        Zar<span>X</span>
      </span>
    </Link>
  );
}
