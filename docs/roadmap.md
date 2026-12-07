# Roadmap

## Phase 0 — MVP (current)

- [x] Rust price–time matching engine with paper accounts
- [x] Seeded BTC/ETH/SOL markets
- [x] Go gateway with Argon2id auth, JWT cookies, origin checks, rate limits
- [x] PostgreSQL users + append-only audit events
- [x] Next.js Persian RTL terminal, order book, chart, portfolio, AI chat
- [x] Read-only MCP server with five tools
- [x] FastAPI copilot with deterministic MCP fallback and optional LLM
- [x] Docker Compose with hardened containers and loopback ports
- [x] CI for Go, Rust, web, and Python

## Phase 1 — Hardening

- [ ] Add unit/integration tests for every gateway handler and engine edge case
- [ ] Add Playwright end-to-end tests for register → order → cancel → portfolio
- [ ] Add CSRF tokens and session revocation
- [ ] Replace in-memory rate limits with Redis
- [ ] Add CSP nonces and remove `unsafe-inline`
- [ ] Add structured audit export and retention policy
- [ ] Add dependency, secret, and container scanning to CI
- [ ] Add OpenTelemetry traces and Prometheus metrics

## Phase 2 — Persistence and replay

- [ ] Persist orders, fills, and balances in PostgreSQL or an append-only log
- [ ] Snapshot engine state and replay from a sequence number
- [ ] Reconcile engine state with the database on startup
- [ ] Add idempotency keys for order placement
- [ ] Add database migration tooling with rollback
- [ ] Add backups and restore drills

## Phase 3 — Controlled execution over MCP

- [ ] OAuth 2.1 authorization server integration
- [ ] Per-user, per-scope access tokens for MCP
- [ ] Explicit human confirmation UI for any AI-proposed order
- [ ] Hard notional/velocity limits and a global kill switch
- [ ] Immutable audit of AI proposals and confirmations
- [ ] Abuse detection and anomaly alerts

## Phase 4 — Scale and operations

- [ ] Deterministic single-writer matching with horizontal read paths
- [ ] Redis/NATS market-data fan-out
- [ ] Multi-region edge, TLS, WAF, and DDoS scrubbing
- [ ] Blue/green deploys and chaos testing
- [ ] Load testing with realistic order-flow profiles
- [ ] Incident-response runbooks and on-call rotation

## Explicit non-goals (for now)

- Real deposits, withdrawals, or custody
- Leverage, derivatives, or margin
- KYC/AML or sanctions screening
- Market making as a business
- Regulatory licensing

These are not “missing features”; they are deliberate boundaries for an
educational paper-trading project. Adding them requires legal, compliance, and
security work far beyond this MVP.
