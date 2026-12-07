export type Side = "buy" | "sell";

export interface Market {
  symbol: string;
  last_price: string | null;
  best_bid: string | null;
  best_ask: string | null;
  spread: string | null;
  change_24h: string | null;
  high_24h: string | null;
  low_24h: string | null;
  volume_24h: string;
}

export interface OrderBookLevel {
  price: string;
  quantity: string;
}

export interface OrderBook {
  symbol: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  timestamp: string;
}

export interface Trade {
  id: string;
  price: string;
  quantity: string;
  side: Side;
  timestamp: string;
}

export interface Order {
  id: string;
  symbol: string;
  side: Side;
  price: string;
  quantity: string;
  remaining: string;
  status: string;
  created_at: string;
}

export interface Balance {
  asset: string;
  available: string;
  locked: string;
}

export interface Account {
  user_id: string;
  balances: Balance[];
  total_equity_usdt: string;
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

export interface PlaceOrderResponse {
  order: Order;
  trades: Trade[];
}

export interface WsSnapshot {
  type: "snapshot";
  symbol: string;
  orderbook: OrderBook;
  trades: Trade[];
  markets: Market[];
  server_time: string;
}

export interface ChatResponse {
  reply: string;
  model: string;
  tools_used: string[];
}

export interface PriceSelection {
  price: string;
  side: Side;
  nonce: number;
}
