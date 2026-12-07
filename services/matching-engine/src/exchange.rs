use std::{
    collections::{BTreeMap, BTreeSet, HashMap, VecDeque},
    str::FromStr,
};

use chrono::{DateTime, Duration, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::EngineError;

pub const MARKETS: [&str; 3] = ["BTC-USDT", "ETH-USDT", "SOL-USDT"];
const TRADE_HISTORY_LIMIT: usize = 5_000;
const MIN_NOTIONAL: Decimal = Decimal::ONE;
const DEMO_MAKER: &str = "demo-market-maker";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Side {
    Buy,
    Sell,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum OrderType {
    Limit,
    Market,
}

#[derive(Debug, Deserialize)]
pub struct PlaceOrderRequest {
    pub symbol: String,
    pub side: Side,
    #[serde(rename = "type")]
    pub order_type: OrderType,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
}

#[derive(Debug, Clone)]
struct Order {
    id: Uuid,
    user_id: String,
    symbol: String,
    side: Side,
    price: Decimal,
    quantity: Decimal,
    remaining: Decimal,
    created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OrderView {
    pub id: Uuid,
    pub symbol: String,
    pub side: Side,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub remaining: Decimal,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

impl OrderView {
    fn from_order(order: &Order, status: &str) -> Self {
        Self {
            id: order.id,
            symbol: order.symbol.clone(),
            side: order.side,
            price: order.price,
            quantity: order.quantity,
            remaining: order.remaining,
            status: status.to_string(),
            created_at: order.created_at,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct TradeView {
    pub id: Uuid,
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
    pub side: Side,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone)]
struct TradeRecord {
    id: Uuid,
    symbol: String,
    price: Decimal,
    quantity: Decimal,
    side: Side,
    timestamp: DateTime<Utc>,
}

impl TradeRecord {
    fn view(&self) -> TradeView {
        TradeView {
            id: self.id,
            price: self.price,
            quantity: self.quantity,
            side: self.side,
            timestamp: self.timestamp,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct OrderBookLevel {
    #[serde(with = "rust_decimal::serde::str")]
    pub price: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub quantity: Decimal,
}

#[derive(Debug, Clone, Serialize)]
pub struct OrderBookView {
    pub symbol: String,
    pub bids: Vec<OrderBookLevel>,
    pub asks: Vec<OrderBookLevel>,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MarketView {
    pub symbol: String,
    pub last_price: Option<String>,
    pub best_bid: Option<String>,
    pub best_ask: Option<String>,
    pub spread: Option<String>,
    pub change_24h: Option<String>,
    pub high_24h: Option<String>,
    pub low_24h: Option<String>,
    pub volume_24h: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BalanceView {
    pub asset: String,
    #[serde(with = "rust_decimal::serde::str")]
    pub available: Decimal,
    #[serde(with = "rust_decimal::serde::str")]
    pub locked: Decimal,
}

#[derive(Debug, Clone, Serialize)]
pub struct AccountView {
    pub user_id: String,
    pub balances: Vec<BalanceView>,
    #[serde(with = "rust_decimal::serde::str")]
    pub total_equity_usdt: Decimal,
}

#[derive(Debug, Serialize)]
pub struct PlaceOrderResponse {
    pub order: OrderView,
    pub trades: Vec<TradeView>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct Fill {
    maker_user_id: String,
    price: Decimal,
    quantity: Decimal,
    taker_side: Side,
}

#[derive(Debug, Default)]
struct Book {
    bids: BTreeMap<Decimal, VecDeque<Order>>,
    asks: BTreeMap<Decimal, VecDeque<Order>>,
}

impl Book {
    fn best_bid(&self) -> Option<Decimal> {
        self.bids
            .iter()
            .rev()
            .find(|(_, queue)| !queue.is_empty())
            .map(|(price, _)| *price)
    }

    fn best_ask(&self) -> Option<Decimal> {
        self.asks
            .iter()
            .find(|(_, queue)| !queue.is_empty())
            .map(|(price, _)| *price)
    }

    fn insert(&mut self, order: Order) {
        let queue = match order.side {
            Side::Buy => self.bids.entry(order.price).or_default(),
            Side::Sell => self.asks.entry(order.price).or_default(),
        };
        queue.push_back(order);
    }

    fn take_order(&mut self, order_id: Uuid, user_id: &str) -> Result<Option<Order>, EngineError> {
        let mut found = None;
        let mut empty_level = None;

        for (price, queue) in self.bids.iter_mut() {
            if let Some(position) = queue.iter().position(|order| order.id == order_id) {
                if queue[position].user_id != user_id {
                    return Err(EngineError::not_found("Order not found"));
                }
                found = queue.remove(position);
                if queue.is_empty() {
                    empty_level = Some(*price);
                }
                break;
            }
        }

        if found.is_none() {
            for (price, queue) in self.asks.iter_mut() {
                if let Some(position) = queue.iter().position(|order| order.id == order_id) {
                    if queue[position].user_id != user_id {
                        return Err(EngineError::not_found("Order not found"));
                    }
                    found = queue.remove(position);
                    if queue.is_empty() {
                        empty_level = Some(*price);
                    }
                    break;
                }
            }
        }

        if let Some(price) = empty_level {
            self.bids.remove(&price);
            self.asks.remove(&price);
        }

        Ok(found)
    }

    fn user_orders(&self, user_id: &str) -> Vec<&Order> {
        self.bids
            .values()
            .chain(self.asks.values())
            .flat_map(|queue| queue.iter())
            .filter(|order| order.user_id == user_id)
            .collect()
    }
}

#[derive(Debug, Clone)]
struct Account {
    available: HashMap<String, Decimal>,
    locked: HashMap<String, Decimal>,
}

impl Account {
    fn with_balances(usdt: &str, btc: &str, eth: &str, sol: &str) -> Self {
        let mut account = Self {
            available: HashMap::new(),
            locked: HashMap::new(),
        };
        account.deposit("USDT", dec(usdt));
        account.deposit("BTC", dec(btc));
        account.deposit("ETH", dec(eth));
        account.deposit("SOL", dec(sol));
        account
    }

    fn paper() -> Self {
        Self::with_balances("100000", "10", "100", "1000")
    }

    fn market_maker() -> Self {
        Self::with_balances("50000000", "500", "50000", "500000")
    }

    fn available_of(&self, asset: &str) -> Decimal {
        self.available.get(asset).copied().unwrap_or(Decimal::ZERO)
    }

    fn locked_of(&self, asset: &str) -> Decimal {
        self.locked.get(asset).copied().unwrap_or(Decimal::ZERO)
    }

    fn lock(&mut self, asset: &str, amount: Decimal) {
        if amount <= Decimal::ZERO {
            return;
        }
        let available = self.available_of(asset) - amount;
        let locked = self.locked_of(asset) + amount;
        self.available.insert(asset.to_string(), available);
        self.locked.insert(asset.to_string(), locked);
    }

    fn unlock(&mut self, asset: &str, amount: Decimal) {
        if amount <= Decimal::ZERO {
            return;
        }
        let amount = amount.min(self.locked_of(asset));
        let available = self.available_of(asset) + amount;
        let locked = self.locked_of(asset) - amount;
        self.available.insert(asset.to_string(), available);
        self.locked.insert(asset.to_string(), locked);
    }

    /// Consume funds that were reserved for an executed fill. Unlike `unlock`,
    /// the amount is removed from `locked` without returning to `available`:
    /// the counterparty receives it through `deposit`.
    fn spend_locked(&mut self, asset: &str, amount: Decimal) {
        if amount <= Decimal::ZERO {
            return;
        }
        // Placement and matching invariants guarantee enough is locked. Clamp
        // defensively so a bug can never create a negative balance.
        let locked = (self.locked_of(asset) - amount).max(Decimal::ZERO);
        self.locked.insert(asset.to_string(), locked);
    }

    fn deposit(&mut self, asset: &str, amount: Decimal) {
        let available = self.available_of(asset) + amount;
        self.available.insert(asset.to_string(), available);
    }

    fn balances(&self) -> Vec<BalanceView> {
        let mut assets = BTreeSet::new();
        assets.extend(self.available.keys());
        assets.extend(self.locked.keys());

        assets
            .into_iter()
            .filter_map(|asset| {
                let available = self.available_of(asset);
                let locked = self.locked_of(asset);
                if available.is_zero() && locked.is_zero() {
                    None
                } else {
                    Some(BalanceView {
                        asset: asset.clone(),
                        available: available.round_dp(8),
                        locked: locked.round_dp(8),
                    })
                }
            })
            .collect()
    }
}

pub struct Exchange {
    books: HashMap<String, Book>,
    accounts: HashMap<String, Account>,
    trades: HashMap<String, VecDeque<TradeRecord>>,
    seeded: bool,
}

impl Exchange {
    pub fn new(seed_demo: bool) -> Self {
        let books = MARKETS
            .iter()
            .map(|symbol| (symbol.to_string(), Book::default()))
            .collect();

        let mut exchange = Self {
            books,
            accounts: HashMap::new(),
            trades: HashMap::new(),
            seeded: false,
        };

        if seed_demo {
            exchange.seed_demo();
            exchange.seeded = true;
        }

        exchange
    }

    pub fn is_seeded(&self) -> bool {
        self.seeded
    }

    pub fn markets(&self) -> Vec<MarketView> {
        MARKETS
            .iter()
            .map(|symbol| self.market_view(symbol))
            .collect()
    }

    pub fn orderbook(&self, symbol: &str, depth: usize) -> Result<OrderBookView, EngineError> {
        let symbol = normalize_symbol(symbol)?;
        let depth = depth.clamp(1, 100);
        let book = self
            .books
            .get(&symbol)
            .ok_or_else(|| EngineError::not_found("Market not found"))?;

        let bids = book
            .bids
            .iter()
            .rev()
            .filter_map(|(price, queue)| {
                let quantity: Decimal = queue.iter().map(|order| order.remaining).sum();
                (!quantity.is_zero()).then_some(OrderBookLevel {
                    price: *price,
                    quantity: quantity.round_dp(8),
                })
            })
            .take(depth)
            .collect();

        let asks = book
            .asks
            .iter()
            .filter_map(|(price, queue)| {
                let quantity: Decimal = queue.iter().map(|order| order.remaining).sum();
                (!quantity.is_zero()).then_some(OrderBookLevel {
                    price: *price,
                    quantity: quantity.round_dp(8),
                })
            })
            .take(depth)
            .collect();

        Ok(OrderBookView {
            symbol,
            bids,
            asks,
            timestamp: Utc::now(),
        })
    }

    pub fn trades(&self, symbol: &str, limit: usize) -> Result<Vec<TradeView>, EngineError> {
        let symbol = normalize_symbol(symbol)?;
        let limit = limit.clamp(1, 200);
        let trades = self
            .trades
            .get(&symbol)
            .map(|history| {
                history
                    .iter()
                    .rev()
                    .take(limit)
                    .map(TradeRecord::view)
                    .collect()
            })
            .unwrap_or_default();
        Ok(trades)
    }

    pub fn open_orders(&self, user_id: &str) -> Vec<OrderView> {
        let mut orders: Vec<OrderView> = self
            .books
            .values()
            .flat_map(|book| book.user_orders(user_id))
            .map(|order| {
                let status = if order.remaining == order.quantity {
                    "open"
                } else {
                    "partial"
                };
                OrderView::from_order(order, status)
            })
            .collect();
        orders.sort_by_key(|order| order.created_at);
        orders
    }

    pub fn account(&mut self, user_id: &str) -> AccountView {
        let balances = self
            .accounts
            .entry(user_id.to_string())
            .or_insert_with(Account::paper)
            .balances();

        let mut total_equity = Decimal::ZERO;
        for balance in &balances {
            let quantity = balance.available + balance.locked;
            let unit_price = if balance.asset == "USDT" {
                Decimal::ONE
            } else {
                self.last_price(&format!("{}-USDT", balance.asset))
                    .unwrap_or(Decimal::ZERO)
            };
            total_equity += quantity * unit_price;
        }

        AccountView {
            user_id: user_id.to_string(),
            balances,
            total_equity_usdt: total_equity.round_dp(2),
        }
    }

    pub fn place_order(
        &mut self,
        user_id: &str,
        request: PlaceOrderRequest,
    ) -> Result<PlaceOrderResponse, EngineError> {
        let symbol = normalize_symbol(&request.symbol)?;

        if request.order_type != OrderType::Limit {
            return Err(EngineError::bad_request(
                "MARKET_ORDER_UNSUPPORTED",
                "Market orders are not supported in the MVP; use a limit order",
            ));
        }

        let price = request.price.round_dp(2);
        let quantity = request.quantity.round_dp(8);

        if price <= Decimal::ZERO || quantity <= Decimal::ZERO {
            return Err(EngineError::bad_request(
                "INVALID_ORDER",
                "Price and quantity must be greater than zero",
            ));
        }
        if price > Decimal::from(10_000_000) || quantity > Decimal::from(1_000_000) {
            return Err(EngineError::bad_request(
                "INVALID_ORDER",
                "Price or quantity exceeds the allowed maximum",
            ));
        }
        if price * quantity < MIN_NOTIONAL {
            return Err(EngineError::bad_request(
                "INVALID_ORDER",
                "Order notional is below the minimum",
            ));
        }

        let (base_asset, quote_asset) = split_symbol(&symbol);
        let notional = price * quantity;

        {
            let account = self
                .accounts
                .entry(user_id.to_string())
                .or_insert_with(Account::paper);
            match request.side {
                Side::Buy => {
                    if account.available_of(quote_asset) < notional {
                        return Err(EngineError::insufficient_funds(format!(
                            "Insufficient {quote_asset} balance"
                        )));
                    }
                    account.lock(quote_asset, notional);
                }
                Side::Sell => {
                    if account.available_of(base_asset) < quantity {
                        return Err(EngineError::insufficient_funds(format!(
                            "Insufficient {base_asset} balance"
                        )));
                    }
                    account.lock(base_asset, quantity);
                }
            }
        }

        let mut order = Order {
            id: Uuid::new_v4(),
            user_id: user_id.to_string(),
            symbol: symbol.clone(),
            side: request.side,
            price,
            quantity,
            remaining: quantity,
            created_at: Utc::now(),
        };

        let mut fills: Vec<Fill> = Vec::new();

        {
            let book = self
                .books
                .get_mut(&symbol)
                .ok_or_else(|| EngineError::not_found("Market not found"))?;

            match request.side {
                Side::Buy => {
                    let prices: Vec<Decimal> = book
                        .asks
                        .range(..=price)
                        .map(|(level_price, _)| *level_price)
                        .collect();

                    for level_price in prices {
                        if order.remaining.is_zero() {
                            break;
                        }

                        let remove_level;
                        {
                            let queue = book
                                .asks
                                .get_mut(&level_price)
                                .expect("ask level exists after range scan");

                            while !order.remaining.is_zero() {
                                let Some(mut maker) = queue.pop_front() else {
                                    break;
                                };
                                let traded = order.remaining.min(maker.remaining);
                                if traded <= Decimal::ZERO {
                                    continue;
                                }

                                order.remaining -= traded;
                                maker.remaining -= traded;

                                let maker_user_id = maker.user_id.clone();

                                if !maker.remaining.is_zero() {
                                    queue.push_front(maker);
                                }

                                fills.push(Fill {
                                    maker_user_id,
                                    price: level_price,
                                    quantity: traded,
                                    taker_side: Side::Buy,
                                });
                            }

                            remove_level = queue.is_empty();
                        }

                        if remove_level {
                            book.asks.remove(&level_price);
                        }
                    }
                }
                Side::Sell => {
                    let prices: Vec<Decimal> = book
                        .bids
                        .range(price..)
                        .rev()
                        .map(|(level_price, _)| *level_price)
                        .collect();

                    for level_price in prices {
                        if order.remaining.is_zero() {
                            break;
                        }

                        let remove_level;
                        {
                            let queue = book
                                .bids
                                .get_mut(&level_price)
                                .expect("bid level exists after range scan");

                            while !order.remaining.is_zero() {
                                let Some(mut maker) = queue.pop_front() else {
                                    break;
                                };
                                let traded = order.remaining.min(maker.remaining);
                                if traded <= Decimal::ZERO {
                                    continue;
                                }

                                order.remaining -= traded;
                                maker.remaining -= traded;

                                let maker_user_id = maker.user_id.clone();

                                if !maker.remaining.is_zero() {
                                    queue.push_front(maker);
                                }

                                fills.push(Fill {
                                    maker_user_id,
                                    price: level_price,
                                    quantity: traded,
                                    taker_side: Side::Sell,
                                });
                            }

                            remove_level = queue.is_empty();
                        }

                        if remove_level {
                            book.bids.remove(&level_price);
                        }
                    }
                }
            }
        }

        for fill in &fills {
            self.settle(&symbol, user_id, fill);
        }

        // If the taker received price improvement, release the surplus that was
        // locked at the limit price. Resting orders keep exactly price * remaining locked.
        if request.side == Side::Buy {
            let spent: Decimal = fills.iter().map(|fill| fill.price * fill.quantity).sum();
            let surplus = (notional - spent) - (price * order.remaining);
            if surplus > Decimal::ZERO {
                if let Some(account) = self.accounts.get_mut(user_id) {
                    account.unlock(quote_asset, surplus);
                }
            }
        }

        let mut trade_views = Vec::with_capacity(fills.len());
        for fill in &fills {
            let record = TradeRecord {
                id: Uuid::new_v4(),
                symbol: symbol.clone(),
                price: fill.price,
                quantity: fill.quantity,
                side: fill.taker_side,
                timestamp: Utc::now(),
            };
            trade_views.push(record.view());
            self.push_trade(record);
        }

        let status = if order.remaining.is_zero() {
            "filled"
        } else if fills.is_empty() {
            "open"
        } else {
            "partial"
        };

        let view = OrderView::from_order(&order, status);

        if !order.remaining.is_zero() {
            self.books
                .get_mut(&symbol)
                .expect("market book")
                .insert(order);
        }

        Ok(PlaceOrderResponse {
            order: view,
            trades: trade_views,
        })
    }

    pub fn cancel_order(
        &mut self,
        user_id: &str,
        order_id: Uuid,
    ) -> Result<OrderView, EngineError> {
        let mut found = None;

        for book in self.books.values_mut() {
            if let Some(order) = book.take_order(order_id, user_id)? {
                found = Some(order);
                break;
            }
        }

        let order = found.ok_or_else(|| EngineError::not_found("Order not found"))?;
        let (base_asset, quote_asset) = split_symbol(&order.symbol);

        if let Some(account) = self.accounts.get_mut(user_id) {
            match order.side {
                Side::Buy => account.unlock(quote_asset, order.price * order.remaining),
                Side::Sell => account.unlock(base_asset, order.remaining),
            }
        }

        Ok(OrderView::from_order(&order, "cancelled"))
    }

    fn settle(&mut self, symbol: &str, taker_user_id: &str, fill: &Fill) {
        let (base_asset, quote_asset) = split_symbol(symbol);
        let quote_amount = fill.price * fill.quantity;

        let (buyer_id, seller_id) = match fill.taker_side {
            Side::Buy => (taker_user_id, fill.maker_user_id.as_str()),
            Side::Sell => (fill.maker_user_id.as_str(), taker_user_id),
        };

        if let Some(buyer) = self.accounts.get_mut(buyer_id) {
            buyer.spend_locked(quote_asset, quote_amount);
            buyer.deposit(base_asset, fill.quantity);
        }

        if let Some(seller) = self.accounts.get_mut(seller_id) {
            seller.spend_locked(base_asset, fill.quantity);
            seller.deposit(quote_asset, quote_amount);
        }
    }

    fn push_trade(&mut self, trade: TradeRecord) {
        let history = self.trades.entry(trade.symbol.clone()).or_default();
        history.push_back(trade);
        while history.len() > TRADE_HISTORY_LIMIT {
            history.pop_front();
        }
    }

    fn last_price(&self, symbol: &str) -> Option<Decimal> {
        self.trades
            .get(symbol)
            .and_then(|history| history.back())
            .map(|trade| trade.price)
            .or_else(|| {
                let book = self.books.get(symbol)?;
                match (book.best_bid(), book.best_ask()) {
                    (Some(bid), Some(ask)) => Some((bid + ask) / Decimal::from(2)),
                    (Some(bid), None) => Some(bid),
                    (None, Some(ask)) => Some(ask),
                    (None, None) => None,
                }
            })
    }

    fn market_view(&self, symbol: &str) -> MarketView {
        let cutoff = Utc::now() - Duration::hours(24);
        let recent: Vec<&TradeRecord> = self
            .trades
            .get(symbol)
            .map(|history| {
                history
                    .iter()
                    .filter(|trade| trade.timestamp >= cutoff)
                    .collect()
            })
            .unwrap_or_default();

        let book = self.books.get(symbol);
        let best_bid = book.and_then(Book::best_bid);
        let best_ask = book.and_then(Book::best_ask);
        let last_price =
            recent
                .last()
                .map(|trade| trade.price)
                .or_else(|| match (best_bid, best_ask) {
                    (Some(bid), Some(ask)) => Some((bid + ask) / Decimal::from(2)),
                    (Some(bid), None) => Some(bid),
                    (None, Some(ask)) => Some(ask),
                    (None, None) => None,
                });

        let change_24h = match (recent.first(), recent.last()) {
            (Some(first), Some(last)) if !first.price.is_zero() => Some(
                ((last.price - first.price) / first.price * Decimal::from(100))
                    .round_dp(2)
                    .to_string(),
            ),
            _ => None,
        };

        let high = recent.iter().map(|trade| trade.price).max();
        let low = recent.iter().map(|trade| trade.price).min();
        let volume: Decimal = recent
            .iter()
            .map(|trade| trade.price * trade.quantity)
            .sum();

        MarketView {
            symbol: symbol.to_string(),
            last_price: last_price.map(|value| value.round_dp(2).to_string()),
            best_bid: best_bid.map(|value| value.round_dp(2).to_string()),
            best_ask: best_ask.map(|value| value.round_dp(2).to_string()),
            spread: match (best_bid, best_ask) {
                (Some(bid), Some(ask)) => Some((ask - bid).round_dp(2).to_string()),
                _ => None,
            },
            change_24h,
            high_24h: high.map(|value| value.round_dp(2).to_string()),
            low_24h: low.map(|value| value.round_dp(2).to_string()),
            volume_24h: volume.round_dp(2).to_string(),
        }
    }

    fn seed_demo(&mut self) {
        self.accounts
            .insert(DEMO_MAKER.to_string(), Account::market_maker());

        let now = Utc::now();
        // (symbol, reference price, typical trade size, book size)
        let config: [(&str, &str, &str, &str); 3] = [
            ("BTC-USDT", "65000.00", "0.25", "0.5"),
            ("ETH-USDT", "3200.00", "3.0", "8"),
            ("SOL-USDT", "150.00", "40.0", "120"),
        ];

        for (symbol, price, trade_size, book_size) in config {
            let center = dec(price);
            let swing = center * dec("0.0022");
            let trade_size = dec(trade_size);

            for i in 0..60 {
                // Deterministic decimal-only wave; no binary floating point.
                let wave_step = match i % 12 {
                    0 => dec("1.0"),
                    1 => dec("0.55"),
                    2 => dec("0.1"),
                    3 => dec("-0.35"),
                    4 => dec("-0.7"),
                    5 => dec("-0.95"),
                    6 => dec("-0.6"),
                    7 => dec("-0.15"),
                    8 => dec("0.3"),
                    9 => dec("0.7"),
                    10 => dec("0.95"),
                    _ => dec("0.4"),
                };
                let trade_price = (center + swing * wave_step).round_dp(2);
                let multiplier = Decimal::from(1 + ((i * 7) % 11)) / dec("4");
                let quantity = (trade_size * multiplier).round_dp(8);
                let side = if i % 2 == 0 { Side::Buy } else { Side::Sell };
                let timestamp = now - Duration::minutes(((60 - i) * 12) as i64);

                self.push_trade(TradeRecord {
                    id: Uuid::new_v4(),
                    symbol: symbol.to_string(),
                    price: trade_price,
                    quantity,
                    side,
                    timestamp,
                });
            }

            let book_quantity = dec(book_size);
            let step = (center * dec("0.00012")).round_dp(2).max(dec("0.01"));

            for i in 1..=10 {
                let offset = step * Decimal::from(i as u32);
                let quantity = (book_quantity
                    * (Decimal::ONE + Decimal::from(i as u32) / Decimal::from(20)))
                .round_dp(8);

                for (side, level_price) in [
                    (Side::Buy, (center - offset).round_dp(2)),
                    (Side::Sell, (center + offset).round_dp(2)),
                ] {
                    let request = PlaceOrderRequest {
                        symbol: symbol.to_string(),
                        side,
                        order_type: OrderType::Limit,
                        price: level_price,
                        quantity,
                    };
                    if let Err(error) = self.place_order(DEMO_MAKER, request) {
                        tracing::warn!(
                            symbol,
                            price = %level_price,
                            error = %error.message,
                            "failed to seed demo order"
                        );
                    }
                }
            }
        }
    }
}

fn normalize_symbol(raw: &str) -> Result<String, EngineError> {
    let symbol = raw.trim().to_uppercase();
    if MARKETS.contains(&symbol.as_str()) {
        Ok(symbol)
    } else {
        Err(EngineError::bad_request(
            "INVALID_SYMBOL",
            format!("Unknown market: {raw}"),
        ))
    }
}

fn split_symbol(symbol: &str) -> (&str, &str) {
    let mut parts = symbol.split('-');
    let base = parts.next().unwrap_or_default();
    let quote = parts.next().unwrap_or("USDT");
    (base, quote)
}

fn dec(value: &str) -> Decimal {
    Decimal::from_str(value).expect("valid decimal literal")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order_request(symbol: &str, side: Side, price: &str, quantity: &str) -> PlaceOrderRequest {
        PlaceOrderRequest {
            symbol: symbol.to_string(),
            side,
            order_type: OrderType::Limit,
            price: dec(price),
            quantity: dec(quantity),
        }
    }

    fn balance(account: &AccountView, asset: &str) -> (Decimal, Decimal) {
        let balance = account
            .balances
            .iter()
            .find(|balance| balance.asset == asset)
            .expect("asset exists");
        (balance.available, balance.locked)
    }

    #[test]
    fn limit_order_matches_at_maker_price() {
        let mut exchange = Exchange::new(false);
        let seller = "seller";
        let buyer = "buyer";

        exchange
            .place_order(seller, order_request("BTC-USDT", Side::Sell, "100.00", "2"))
            .expect("resting sell");

        let result = exchange
            .place_order(buyer, order_request("BTC-USDT", Side::Buy, "110.00", "1"))
            .expect("marketable buy");

        assert_eq!(result.order.status, "filled");
        assert_eq!(result.trades.len(), 1);
        assert_eq!(result.trades[0].price, dec("100.00"));

        let buyer_account = exchange.account(buyer);
        let (usdt_available, _) = balance(&buyer_account, "USDT");
        let (btc_available, _) = balance(&buyer_account, "BTC");
        assert_eq!(usdt_available, dec("99900.00"));
        assert_eq!(btc_available, dec("11"));

        let seller_account = exchange.account(seller);
        let (seller_btc_available, seller_btc_locked) = balance(&seller_account, "BTC");
        let (seller_usdt_available, _) = balance(&seller_account, "USDT");
        assert_eq!(seller_btc_available, dec("8"));
        assert_eq!(seller_btc_locked, dec("1"));
        assert_eq!(seller_usdt_available, dec("100100.00"));

        let book = exchange.orderbook("BTC-USDT", 10).expect("order book");
        assert_eq!(book.asks.len(), 1);
        assert_eq!(book.asks[0].quantity, dec("1"));
    }

    #[test]
    fn price_improvement_releases_surplus_lock() {
        let mut exchange = Exchange::new(false);
        exchange
            .place_order(
                "seller",
                order_request("BTC-USDT", Side::Sell, "100.00", "1"),
            )
            .expect("resting sell");
        exchange
            .place_order("buyer", order_request("BTC-USDT", Side::Buy, "110.00", "1"))
            .expect("marketable buy");

        let account = exchange.account("buyer");
        let (usdt_available, usdt_locked) = balance(&account, "USDT");
        assert_eq!(usdt_available, dec("99900.00"));
        assert_eq!(usdt_locked, Decimal::ZERO);
    }

    #[test]
    fn cancel_releases_locked_balance() {
        let mut exchange = Exchange::new(false);
        let placed = exchange
            .place_order(
                "seller",
                order_request("BTC-USDT", Side::Sell, "100.00", "1"),
            )
            .expect("resting sell");

        exchange
            .cancel_order("seller", placed.order.id)
            .expect("cancel");

        let account = exchange.account("seller");
        let (btc_available, btc_locked) = balance(&account, "BTC");
        assert_eq!(btc_available, dec("10"));
        assert_eq!(btc_locked, Decimal::ZERO);
        assert!(exchange.open_orders("seller").is_empty());
    }

    #[test]
    fn rejects_insufficient_balance() {
        let mut exchange = Exchange::new(false);
        let error = exchange
            .place_order(
                "buyer",
                order_request("BTC-USDT", Side::Buy, "65000.00", "2"),
            )
            .expect_err("must fail");
        assert_eq!(error.code, "INSUFFICIENT_FUNDS");
    }

    #[test]
    fn seeded_market_has_liquidity() {
        let exchange = Exchange::new(true);
        let book = exchange.orderbook("BTC-USDT", 10).expect("order book");
        assert!(!book.bids.is_empty());
        assert!(!book.asks.is_empty());
        assert!(book.best_bid_less_than_best_ask());
    }

    impl OrderBookView {
        fn best_bid_less_than_best_ask(&self) -> bool {
            match (self.bids.first(), self.asks.first()) {
                (Some(bid), Some(ask)) => bid.price < ask.price,
                _ => false,
            }
        }
    }
}
