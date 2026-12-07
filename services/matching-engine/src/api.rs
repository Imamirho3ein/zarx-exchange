use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{delete, get},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::{
    error::EngineError,
    exchange::{
        AccountView, Exchange, MarketView, OrderBookView, OrderView, PlaceOrderRequest,
        PlaceOrderResponse, TradeView,
    },
};

#[derive(Clone)]
pub struct AppState {
    pub exchange: Arc<RwLock<Exchange>>,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/api/v1/markets", get(markets))
        .route("/api/v1/orderbook/{symbol}", get(orderbook))
        .route("/api/v1/trades/{symbol}", get(trades))
        .route("/api/v1/orders", get(open_orders).post(place_order))
        .route("/api/v1/orders/{order_id}", delete(cancel_order))
        .route("/api/v1/account", get(account))
        .with_state(state)
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    service: &'static str,
    version: &'static str,
    seeded: bool,
}

async fn health(State(state): State<AppState>) -> Json<HealthResponse> {
    let seeded = state.exchange.read().await.is_seeded();
    Json(HealthResponse {
        status: "ok",
        service: "matching-engine",
        version: env!("CARGO_PKG_VERSION"),
        seeded,
    })
}

async fn markets(State(state): State<AppState>) -> Json<Vec<MarketView>> {
    Json(state.exchange.read().await.markets())
}

#[derive(Deserialize)]
struct DepthQuery {
    #[serde(default = "default_depth")]
    depth: usize,
}

fn default_depth() -> usize {
    20
}

async fn orderbook(
    State(state): State<AppState>,
    Path(symbol): Path<String>,
    Query(query): Query<DepthQuery>,
) -> Result<Json<OrderBookView>, EngineError> {
    let book = state
        .exchange
        .read()
        .await
        .orderbook(&symbol, query.depth)?;
    Ok(Json(book))
}

#[derive(Deserialize)]
struct TradeQuery {
    #[serde(default = "default_trade_limit")]
    limit: usize,
}

fn default_trade_limit() -> usize {
    50
}

async fn trades(
    State(state): State<AppState>,
    Path(symbol): Path<String>,
    Query(query): Query<TradeQuery>,
) -> Result<Json<Vec<TradeView>>, EngineError> {
    let trades = state.exchange.read().await.trades(&symbol, query.limit)?;
    Ok(Json(trades))
}

async fn open_orders(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Vec<OrderView>>, EngineError> {
    let user_id = require_user(&headers)?;
    let orders = state.exchange.read().await.open_orders(&user_id);
    Ok(Json(orders))
}

async fn account(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<AccountView>, EngineError> {
    let user_id = require_user(&headers)?;
    let account = state.exchange.write().await.account(&user_id);
    Ok(Json(account))
}

async fn place_order(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(request): Json<PlaceOrderRequest>,
) -> Result<(StatusCode, Json<PlaceOrderResponse>), EngineError> {
    let user_id = require_user(&headers)?;
    let response = state
        .exchange
        .write()
        .await
        .place_order(&user_id, request)?;
    Ok((StatusCode::CREATED, Json(response)))
}

async fn cancel_order(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(order_id): Path<String>,
) -> Result<Json<OrderView>, EngineError> {
    let user_id = require_user(&headers)?;
    let order_id = Uuid::parse_str(&order_id).map_err(|_| {
        EngineError::bad_request("INVALID_ORDER_ID", "Order id must be a valid UUID")
    })?;
    let order = state
        .exchange
        .write()
        .await
        .cancel_order(&user_id, order_id)?;
    Ok(Json(order))
}

fn require_user(headers: &HeaderMap) -> Result<String, EngineError> {
    let value = headers
        .get("x-user-id")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.len() <= 128)
        .filter(|value| {
            value
                .chars()
                .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
        })
        .ok_or_else(EngineError::unauthorized)?;

    Ok(value.to_string())
}
