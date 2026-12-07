export interface MarketMeta {
  symbol: string;
  base: string;
  quote: string;
  name: string;
  color: string;
}

export const MARKETS: MarketMeta[] = [
  {
    symbol: "BTC-USDT",
    base: "BTC",
    quote: "USDT",
    name: "Bitcoin",
    color: "#f7931a",
  },
  {
    symbol: "ETH-USDT",
    base: "ETH",
    quote: "USDT",
    name: "Ethereum",
    color: "#7c8cf8",
  },
  {
    symbol: "SOL-USDT",
    base: "SOL",
    quote: "USDT",
    name: "Solana",
    color: "#14f195",
  },
];

export const DEFAULT_SYMBOL = "BTC-USDT";

export function normalizeSymbol(value: string): string | null {
  const symbol = value.trim().toUpperCase();
  return MARKETS.some((market) => market.symbol === symbol) ? symbol : null;
}

export function getMarketMeta(symbol: string): MarketMeta {
  const normalized = symbol.toUpperCase();
  const known = MARKETS.find((market) => market.symbol === normalized);
  if (known) {
    return known;
  }
  const [base = normalized, quote = "USDT"] = normalized.split("-");
  return {
    symbol: normalized,
    base,
    quote,
    name: base,
    color: "#22d3ee",
  };
}

export function splitSymbol(symbol: string): { base: string; quote: string } {
  const [base = symbol, quote = "USDT"] = symbol.toUpperCase().split("-");
  return { base, quote };
}
