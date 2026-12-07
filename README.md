# ZarX Exchange

[![CI](https://github.com/Imamirho3ein/zarx-exchange/actions/workflows/ci.yml/badge.svg)](https://github.com/Imamirho3ein/zarx-exchange/actions/workflows/ci.yml)

> A deliberately polyglot, security-first **paper-trading crypto exchange MVP**.
> Real order book, real matching logic, zero real funds.

ZarX is a full-stack reference exchange: a Rust price–time-priority matching
engine, a Go API gateway, a PostgreSQL identity/audit store, a Next.js trading
terminal, and a Python AI copilot that reads live market data **only through the
project's own MCP server**.

The UI is Persian (RTL) with standard English trading terms. The entire system
runs locally with one Docker Compose command.

---

## Why ZarX

Most "crypto exchange" demos are a database table and a fake price chart. ZarX
actually matches orders:

- **Limit order book** with strict price–time priority, partial fills, price
  improvement, balance locking, cancellation, and settlement.
- **Three seeded markets**: BTC/USDT, ETH/USDT, SOL/USDT with demo liquidity and
  24h paper statistics.
- **Real authentication** with Argon2id, HttpOnly session cookies, origin
  validation, per-IP rate limiting, and an append-only audit trail.
- **Live market data** over a WebSocket hub with REST polling fallback.
- **MCP-native AI**: the copilot launches the ZarX MCP server over stdio and can
  inspect markets, order books, trades, and order risk. It has no execution
  tools, by design.
- **Polyglot by intent**: each layer uses the language best suited to its job.

> ⚠️ **Not production-ready.** Paper trading only. No real funds, no custody, no
> regulatory controls, no persistence for orders/balances. Read
> [`docs/security.md`](docs/security.md) before deploying anything.

---

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>Next.js UI · fa-IR RTL"] -->|"/api/* same-origin"| W["Web<br/>Next.js 15"]
    W -->|"reverse proxy"| G["API Gateway<br/>Go 1.24"]
    G -->|"SQL"| P[("PostgreSQL 16<br/>users · audit")]
    G -->|"X-User-Id (internal)"| E["Matching Engine<br/>Rust 1.85 / Axum"]
    W -->|"/ai-api/chat"| A["AI Copilot<br/>Python 3.12 / FastAPI"]
    A -->|"MCP over stdio"| M["ZarX MCP Server<br/>Python"]
    M -->|"read-only HTTP"| G
    M -.->|"streamable HTTP :8765<br/>(local desktop clients)"| X["External MCP clients"]

    E ---|"in-memory books<br/>paper accounts"| E
```

### Request paths

| Path | Flow |
| --- | --- |
| Login / register | Browser → Next `/api/*` → Go gateway → PostgreSQL |
| Market data | Engine → Go gateway → Next proxy / WebSocket hub → Browser |
| Place / cancel order | Browser → Go gateway (JWT cookie) → Rust engine |
| AI chat | Browser → Next route handler (rate limit) → FastAPI → MCP stdio → gateway |
| External MCP | Desktop AI client → `http://127.0.0.1:8765/mcp` (read-only) |

### Stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Web | Next.js 15, React 19, TypeScript | Persian RTL terminal, auth UI, portfolio, AI chat |
| Gateway | Go 1.24, `net/http`, pgx, Argon2id, JWT | Auth, validation, rate limits, proxy, WebSocket fan-out |
| Matching engine | Rust 1.85, Axum, Tokio, `rust_decimal` | Price–time order book, paper accounts, trades |
| Identity store | PostgreSQL 16 | Users, Argon2id hashes, append-only audit events |
| AI service | Python 3.12, FastAPI | MCP tool loop, optional OpenAI-compatible LLM, deterministic fallback |
| MCP server | Python, official MCP SDK | Read-only market intelligence tools |
| Edge (dev) | Docker Compose | Hardened containers, loopback-only published ports |

---

## Quick start

### Prerequisites

- Docker Desktop with Docker Compose v2
- `openssl` (Linux/macOS) or PowerShell 5.1+ (Windows)

### 1. Generate secrets

```powershell
# Windows
.\scripts\setup.ps1
```

```bash
# Linux / macOS / Git Bash
bash scripts/setup.sh
```

The script copies `.env.example` to `.env` and fills in fresh random hex secrets.
It refuses to overwrite an existing `.env`.

### 2. Start the stack

```bash
docker compose up --build
```

First build downloads Rust/Go/Node/Python dependencies and can take a few
minutes.

### 3. Open the terminal

| Service | URL |
| --- | --- |
| Trading terminal | http://localhost:3000/trade/BTC-USDT |
| Portfolio | http://localhost:3000/portfolio |
| Gateway health | http://localhost:8080/health |
| MCP endpoint (local only) | http://127.0.0.1:8765/mcp |

Create an account with any email and a password of **at least 12 characters**.
Every new paper account receives:

| Asset | Starting balance |
| --- | --- |
| USDT | 100,000 |
| BTC | 10 |
| ETH | 100 |
| SOL | 1,000 |

Place a limit order above the best ask (buy) or below the best bid (sell) to add
liquidity; cross the spread to execute immediately against seeded demo orders.

### 4. Optional: enable an LLM

The copilot works **without any API key** using a deterministic MCP rule engine.
For free-form analysis, add an OpenAI-compatible model to `.env`:

```dotenv
OPENAI_API_KEY=sk-...
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_MODEL=gpt-4.1-mini
```

Then restart the AI service:

```bash
docker compose up -d --build ai
```

The model never receives trading authority. It can only call the read-only MCP
tools exposed by the ZarX server.

---

## Local development (without Docker for the app layers)

Docker Compose is the canonical path. For faster iteration:

```bash
# 1. Postgres only
docker compose up -d postgres

# 2. Matching engine (Rust 1.85+)
cd services/matching-engine
cargo run

# 3. Gateway (Go 1.24+)
cd services/api-gateway
DATABASE_URL='postgres://zarx:<password>@localhost:5432/zarx?sslmode=disable' \
JWT_SECRET='<at-least-32-characters>' \
ENGINE_URL='http://localhost:8081' \
go run ./cmd/server

# 4. AI + MCP (Python 3.12+)
cd services/ai
python -m venv .venv
. .venv/bin/activate            # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt -r ../mcp-server/requirements.txt
PYTHONPATH="../mcp-server:$PYTHONPATH" uvicorn zarx_ai.main:app --port 8000

# 5. Web (Node 22+)
cd apps/web
npm install
npm run dev
```

When running locally, the web app expects the gateway at `http://localhost:8080`
and the AI service at `http://localhost:8000` (see `next.config.ts` and
`app/ai-api/chat/route.ts`).

---

## API overview

All browser traffic goes through the Next.js same-origin proxy. The gateway
also accepts direct JSON requests with a bearer token, which is useful for
scripts.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | — | Create account, set session cookie |
| `POST` | `/api/v1/auth/login` | — | Sign in, set session cookie |
| `POST` | `/api/v1/auth/logout` | — | Clear session cookie |
| `GET` | `/api/v1/auth/me` | Cookie/JWT | Current profile |
| `GET` | `/api/v1/markets` | — | Market statistics |
| `GET` | `/api/v1/orderbook/{symbol}?depth=20` | — | Aggregated bids/asks |
| `GET` | `/api/v1/trades/{symbol}?limit=50` | — | Recent public trades |
| `GET` | `/api/v1/account` | Cookie/JWT | Paper balances + equity |
| `GET` | `/api/v1/orders` | Cookie/JWT | Open orders |
| `POST` | `/api/v1/orders` | Cookie/JWT | Place a limit order |
| `DELETE` | `/api/v1/orders/{id}` | Cookie/JWT | Cancel an open order |
| `GET` | `/ws?symbol=BTC-USDT` | — | Snapshot stream (1s interval) |
| `GET` | `/health` | — | Gateway + DB + engine health |

Order placement example:

```bash
curl -s http://localhost:8080/api/v1/orders \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <jwt>' \
  -d '{"symbol":"BTC-USDT","side":"buy","type":"limit","price":"64000.00","quantity":"0.01"}'
```

See [`docs/api.md`](docs/api.md) for error envelopes, status codes, and more
examples.

---

## MCP tools

The ZarX MCP server exports **read-only** tools. Order execution is deliberately
absent until OAuth 2.1, scoped consent, and human confirmation are implemented.

| Tool | Description |
| --- | --- |
| `list_markets` | Markets with 24h price, high, low, and volume |
| `get_market_snapshot` | Last price, bid/ask, spread, depth, trade pressure |
| `get_recent_trades` | Recent public trades (newest first) |
| `preview_limit_order` | Notional, spread impact, and risk warnings — never submits |
| `get_exchange_health` | Gateway, database, and engine health |

The AI service launches an **isolated stdio MCP process per request**, so a
crash or prompt-injection attempt cannot affect another session. External
desktop clients can attach to the loopback Streamable HTTP endpoint instead.

See [`docs/mcp.md`](docs/mcp.md) for protocol details and client configuration.

---

## Security highlights

- Argon2id (64 MiB, 3 iterations) with concurrency limiting and timing
  equalization for unknown emails.
- JWT in an `HttpOnly`, `SameSite=Lax` cookie; `Secure` when `COOKIE_SECURE=true`.
- Origin allow-list on every state-changing request; no wildcard CORS.
- Per-IP token buckets for general traffic and a stricter bucket for auth.
- Security headers on the gateway, web app, and AI service.
- Gateway is the only service allowed to send `X-User-Id` to the engine; engine
  ports are never published.
- Containers drop all Linux capabilities, enable `no-new-privileges`, run
  read-only where possible, and publish only loopback ports.
- All state-changing auth events are written to an append-only audit table.
- MCP is read-only and treated as untrusted input by the AI.

Known gaps and the production checklist are documented in
[`docs/security.md`](docs/security.md).

---

## Tests

```bash
# Rust matching engine
cd services/matching-engine && cargo test

# Go gateway
cd services/api-gateway && go test ./...

# Web
cd apps/web && npm run typecheck && npm run build

# Python
python -m compileall services/ai/zarx_ai services/mcp-server/zarx_mcp
```

CI runs the same checks on every push and pull request.

---

## Repository layout

```
zarx-exchange/
├── apps/web/                  # Next.js 15 Persian RTL terminal
├── services/
│   ├── api-gateway/           # Go auth, rate limiting, proxy, WebSocket hub
│   ├── matching-engine/       # Rust order book and paper accounts
│   ├── ai/                    # FastAPI copilot + MCP stdio client
│   └── mcp-server/            # Read-only MCP tools
├── db/migrations/             # PostgreSQL schema
├── docs/                      # Architecture, security, API, MCP, deployment, roadmap
├── scripts/                   # Secret generation
├── docker-compose.yml
└── .env.example
```

---

## Roadmap

- Persist orders, fills, and balances with event sourcing + replay.
- Multi-instance engine with deterministic sequencing and snapshots.
- Redis-backed rate limits and WebSocket fan-out.
- MCP OAuth 2.1, scoped consent, and confirmation-gated execution.
- Observability: OpenTelemetry traces, Prometheus metrics, structured audit
  exports.
- Hardened production edge: TLS, WAF, DDoS protection, CSP nonces, secret
  manager, backups, and disaster recovery drills.

See [`docs/roadmap.md`](docs/roadmap.md) for the detailed plan, and
[`docs/deployment.md`](docs/deployment.md) for the production / DDoS-resilience
reference architecture. Also available in Persian: [`docs/fa.md`](docs/fa.md).

---

## License

MIT — see [`LICENSE`](LICENSE).

**Disclaimer:** ZarX is an educational simulation. Nothing here is financial
advice. Do not connect real funds, real customer data, or production
credentials to this codebase.
