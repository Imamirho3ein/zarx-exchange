# Architecture

## Design principles

1. **Separate trust boundaries.** The browser never talks to the matching engine
   directly. Only the Go gateway can attach the internal `X-User-Id` header.
2. **Use the right runtime per job.** Rust for deterministic matching and decimal
   math; Go for network-facing auth/proxy work; Python for AI/MCP iteration; web
   tooling for the terminal.
3. **Keep the MVP honest.** Orders, fills, and balances are in memory. The
   PostgreSQL database stores identities and audit events only.
4. **AI is a reader, not an actor.** The copilot reaches data exclusively through
   read-only MCP tools.

## Components

### Web (`apps/web`)

Next.js App Router application with a Persian RTL interface.

- `/trade/[symbol]` — server component validates the symbol, then renders the
  client trading terminal.
- `/portfolio` — paper balances, allocation, and open orders.
- `/login`, `/register` — auth forms backed by the cookie session.
- `/ai-api/chat` — a server-side route handler with per-IP rate limiting that
  proxies to the internal AI service.
- `lib/hooks.ts` — REST snapshot + WebSocket stream with automatic reconnect and
  polling fallback.

Market data arrives through the gateway WebSocket hub (`/ws?symbol=...`) and is
also polled over REST when the socket is unavailable.

### API gateway (`services/api-gateway`)

A Go `net/http` service that owns the public API.

- **Auth**: Argon2id hashing, JWT with HS256, HttpOnly cookie, timing
  equalization for unknown emails.
- **Validation**: strict JSON decoding (`DisallowUnknownFields`), body limits,
  symbol and UUID validation.
- **Protection**: origin allow-list, per-IP token buckets, security headers,
  panic recovery, request IDs, structured access logs.
- **Proxy**: adds the authenticated user ID as `X-User-Id` and forwards to the
  engine. The engine rejects requests without it.
- **WebSocket hub**: one-second snapshots fanned out per symbol, with slow
  consumers dropped instead of stalling the hub.

The gateway is the only process with a route to both PostgreSQL and the engine.

### Matching engine (`services/matching-engine`)

An Axum/Tokio service holding all market state in memory.

- `BTreeMap<Decimal, VecDeque<Order>>` per side gives price ordering plus FIFO
  time priority at each level.
- `rust_decimal` avoids binary floating-point errors in prices and balances.
- A single `RwLock<Exchange>` serializes order placement, cancellation, and
  settlement. This is simple and correct for an MVP; throughput is bounded by
  the write lock.
- Demo liquidity is seeded at startup from a funded market-maker account.

### Database (`db/migrations`)

PostgreSQL 16 stores:

- `users` — email, Argon2id hash, display name, timestamps.
- `audit_events` — append-only auth and trading actions with IP, user agent,
  and JSON metadata.

Matching state is intentionally **not** persisted in the MVP.

### AI service (`services/ai`)

FastAPI service exposing `POST /api/v1/chat`.

1. Opens a short-lived MCP session over stdio (`python -m zarx_mcp.server`).
2. Lists available tools from the server.
3. If an OpenAI-compatible model is configured, runs a bounded tool-calling loop
   (maximum four model turns, maximum 12 KB per tool result).
4. Otherwise uses a deterministic rules engine that calls
   `get_market_snapshot` and formats a Persian market brief.
5. Returns the reply, model name, and tools used.

The LLM never sees the user's JWT or trading credentials.

### MCP server (`services/mcp-server`)

Implements the Model Context Protocol with the official Python SDK. It exposes
read-only market intelligence tools and proxies public gateway endpoints. It has
no order-placement tool, no database access, and no secrets.

Two transports are supported:

- **stdio** — used by the AI service per request.
- **Streamable HTTP** — used by external desktop AI clients on loopback.

## Order lifecycle

1. **Validate** — symbol, limit-only type, positive price/quantity, maximum
   bounds, minimum notional of 1 USDT.
2. **Lock funds** — a buy locks `price × quantity` quote asset; a sell locks
   `quantity` base asset.
3. **Match** — walk opposite book levels while they cross the limit price, in
   price–time priority, producing partial or complete fills.
4. **Settle** — at the maker's price:
   - buyer unlocks quote and receives base,
   - seller unlocks base and receives quote.
5. **Release surplus** — a buy that received price improvement unlocks the
   difference between its limit notional and the actual spend.
6. **Rest** — any remainder is inserted into the book at the limit price.
7. **Cancel** — removes the remainder and unlocks exactly the reserved amount.

### Invariants

- A user cannot lock more than their available balance.
- A resting order's reservation equals `price × remaining` (buy) or `remaining`
  (sell).
- Fills always execute at the maker's price.
- A cancel is idempotent from the client's perspective: a missing or
  already-filled order returns `NOT_FOUND` without leaking other users' data.
- Trade history is capped at 5,000 records per market (MVP memory bound).

### Matching pseudocode

```text
place(user, side, limit, qty):
  lock funds at limit
  remaining = qty
  for level in opposite_book while level crosses limit:
    for maker in level.fifo while remaining > 0:
      traded = min(remaining, maker.remaining)
      settle(taker, maker, level.price, traded)
      remaining -= traded
  release price-improvement surplus
  if remaining > 0: insert resting order at limit
```

## Market-data flow

```text
Engine REST snapshot
      │
      ▼
Gateway Hub (1s ticker) ──► WebSocket clients (per symbol)
      │
      └─► REST fallback polling from the browser
```

The hub fetches `markets`, `orderbook`, and `trades` once per tick per active
symbol and sends a JSON snapshot:

```json
{
  "type": "snapshot",
  "symbol": "BTC-USDT",
  "orderbook": { "bids": [], "asks": [] },
  "trades": [],
  "markets": [],
  "server_time": "2026-01-01T00:00:00Z"
}
```

## Failure modes

| Failure | Behavior |
| --- | --- |
| PostgreSQL down | Gateway `/health` returns 503; auth endpoints fail closed |
| Engine down | Trading endpoints return `502 UPSTREAM_UNAVAILABLE`; market UI polls and reconnects |
| WebSocket drop | Client retries every 2.2s and polls REST every 4s meanwhile |
| AI/LLM down | Chat route returns a Persian error; core trading is unaffected |
| MCP tool error | Assistant falls back to a safe message; no partial execution path |
| Engine restart | In-memory books and paper balances reset; users and audit events survive |
| Slow WebSocket consumer | Dropped from the hub without affecting other clients |

## Scaling path

The MVP is a single instance of every service. A production design would:

- Move matching to a deterministic single-writer log with snapshots and replay.
- Persist orders/fills/balances and reconcile with the engine.
- Replace in-memory WebSocket fan-out with Redis/NATS.
- Move rate limiting to a shared store or edge proxy.
- Add read replicas and a proper migration runner for PostgreSQL.
- Run multiple stateless gateways and AI workers behind a load balancer.
- Put TLS, WAF, and DDoS protection in front of the only public origin.
