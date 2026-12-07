# HTTP API

Base URL (direct gateway): `http://localhost:8080`
Browser base URL (Next.js proxy): `http://localhost:3000`

## Conventions

- JSON only, UTF-8.
- Money and quantities are **decimal strings**, never floats:
  `"price": "65000.00"`, `"quantity": "0.125"`.
- Errors use one envelope:

```json
{
  "error": {
    "code": "INSUFFICIENT_FUNDS",
    "message": "Insufficient USDT balance"
  }
}
```

- Authentication accepts either the `zarx_session` cookie or
  `Authorization: Bearer <jwt>`.
- State-changing browser requests must send an allowed `Origin`.
- All responses include `X-Request-Id`; auth and market responses are
  `Cache-Control: no-store`.

## Auth

### `POST /api/v1/auth/register`

```json
{
  "email": "sara@example.com",
  "password": "a-strong-password-12+",
  "display_name": "سارا"
}
```

`201 Created`, sets the session cookie:

```json
{
  "user": {
    "id": "0f5d...",
    "email": "sara@example.com",
    "display_name": "سارا",
    "created_at": "2026-01-01T12:00:00Z"
  }
}
```

Errors: `400 VALIDATION_ERROR`, `409 EMAIL_TAKEN`, `429 RATE_LIMITED`.

### `POST /api/v1/auth/login`

```json
{ "email": "sara@example.com", "password": "a-strong-password-12+" }
```

`200 OK`, sets the session cookie. Always returns
`401 INVALID_CREDENTIALS` for a bad email or password.

### `POST /api/v1/auth/logout`

`204 No Content`, clears the cookie.

### `GET /api/v1/auth/me`

`200 OK` with `{ "user": { ... } }`, or `401 UNAUTHORIZED`.

## Market data

### `GET /api/v1/markets`

```json
[
  {
    "symbol": "BTC-USDT",
    "last_price": "65012.34",
    "best_bid": "65010.00",
    "best_ask": "65020.00",
    "spread": "10.00",
    "change_24h": "0.42",
    "high_24h": "65400.00",
    "low_24h": "64100.00",
    "volume_24h": "18452300.00"
  }
]
```

### `GET /api/v1/orderbook/{symbol}?depth=20`

```json
{
  "symbol": "BTC-USDT",
  "bids": [{ "price": "65010.00", "quantity": "0.5" }],
  "asks": [{ "price": "65020.00", "quantity": "0.7" }],
  "timestamp": "2026-01-01T12:00:00Z"
}
```

`depth` is clamped by the engine to 1–100.

### `GET /api/v1/trades/{symbol}?limit=50`

Newest first; `limit` is clamped to 1–200. `side` is the taker side.

## Trading (authenticated)

### `GET /api/v1/account`

```json
{
  "user_id": "0f5d...",
  "balances": [
    { "asset": "BTC", "available": "10.00000000", "locked": "0.10000000" },
    { "asset": "USDT", "available": "93500.00000000", "locked": "0.00000000" }
  ],
  "total_equity_usdt": "743500.00"
}
```

### `GET /api/v1/orders`

Returns open and partially filled orders for the authenticated user.

### `POST /api/v1/orders`

Limit orders only in the MVP.

```json
{
  "symbol": "BTC-USDT",
  "side": "buy",
  "type": "limit",
  "price": "64000.00",
  "quantity": "0.01"
}
```

`201 Created`:

```json
{
  "order": {
    "id": "37b6...",
    "symbol": "BTC-USDT",
    "side": "buy",
    "price": "64000.00",
    "quantity": "0.01000000",
    "remaining": "0.01000000",
    "status": "open",
    "created_at": "2026-01-01T12:01:00Z"
  },
  "trades": []
}
```

`status` is `open`, `partial`, or `filled`.

Errors: `INSUFFICIENT_FUNDS`, `INVALID_ORDER`, `INVALID_SYMBOL`,
`MARKET_ORDER_UNSUPPORTED`, `UPSTREAM_UNAVAILABLE`.

### `DELETE /api/v1/orders/{uuid}`

`200 OK` with the cancelled order. Returns `404 NOT_FOUND` if the order is not
open or not owned by the caller.

## WebSocket

`GET /ws?symbol=BTC-USDT` upgrades to a WebSocket. The server sends a snapshot
every second:

```json
{
  "type": "snapshot",
  "symbol": "BTC-USDT",
  "orderbook": { "symbol": "BTC-USDT", "bids": [], "asks": [], "timestamp": "..." },
  "trades": [],
  "markets": [],
  "server_time": "2026-01-01T12:00:00Z"
}
```

- Client messages are ignored and limited to 1 KiB.
- Ping/pong keeps the connection alive; the server pings every 25s.
- A slow consumer is disconnected rather than blocking the hub.
- The browser client reconnects with backoff and polls REST meanwhile.

## Health

`GET /health` returns `200` when PostgreSQL and the engine respond, otherwise
`503`:

```json
{
  "status": "ok",
  "service": "api-gateway",
  "version": "0.1.0",
  "database": "ok",
  "engine": "ok",
  "timestamp": "2026-01-01T12:00:00Z"
}
```

## Status codes

| Code | Meaning |
| --- | --- |
| `400` | Validation, invalid order, insufficient funds (domain error) |
| `401` | Missing/invalid session |
| `403` | Disallowed origin |
| `404` | Unknown market/order/route |
| `409` | Email already registered |
| `413` | Body too large |
| `429` | Rate limited |
| `502` | Engine unavailable |
| `503` | Gateway dependency unavailable / maintenance |
