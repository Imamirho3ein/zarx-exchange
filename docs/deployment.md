# Production deployment notes

The Compose stack is a **local demo**, not a production deployment. This page
describes the infrastructure needed to turn the same components into an
available, DDoS-resistant service. None of it is implemented in the MVP.

## What the MVP deliberately lacks

- No TLS termination, WAF, CDN, or DDoS scrubbing.
- No shared rate-limit store; limits are per gateway process.
- No persistence or replay for orders, fills, or paper balances.
- No replicated matching engine or failover.
- No secret manager, image signing, or SBOM pipeline.
- No authentication on the loopback MCP HTTP endpoint.

Application code cannot absorb a volumetric DDoS attack. Availability requires
an edge provider that scrubs traffic before it reaches the origin.

## Reference topology

```mermaid
flowchart TB
    U["Users"] --> E["Anycast edge<br/>CDN · WAF · DDoS scrubbing · TLS 1.3"]
    E -->|"clean traffic only"| LB["Regional load balancer"]
    LB --> W1["Web replicas<br/>Next.js standalone"]
    LB --> G1["Gateway replicas<br/>Go · stateless"]
    W1 --> G1
    G1 --> R[("Redis<br/>shared rate limits · pub/sub")]
    G1 --> P[("PostgreSQL primary<br/>users · audit")]
    P --> PR[("Read replicas<br/>audit queries")]
    G1 -->|"private network · mTLS"| M["Matching engine leader<br/>single writer"]
    M --> L[("Append-only order log<br/>+ snapshots")]
    M -.->|"warm standby"| M2["Matching engine standby"]
    AI["AI workers<br/>isolated egress"] --> MCP["MCP server<br/>OAuth 2.1 · read-only"]
    MCP --> G1
```

## Edge layer

- Put a single public origin behind Cloudflare, AWS Shield Advanced, or an
  equivalent provider with L3/L4/L7 scrubbing.
- Terminate TLS 1.2+ only (prefer 1.3), enable HSTS preload, and redirect HTTP.
- Enable managed WAF rules, bot management, and per-route rate limits.
- Cache immutable static assets; never cache `/api/*`, `/ai-api/*`, or `/ws`.
- Set connection and header timeouts at the edge, plus request-body limits.
- Use health-checked origin pools and automatic failover between regions.
- Block direct access to origin IPs with security groups/firewall rules.

## Web and gateway

- Run at least three stateless web and gateway replicas across zones.
- Replace in-memory token buckets with Redis or edge rate limiting so limits
  apply across replicas.
- Add circuit breakers and bulkheads around PostgreSQL and the engine.
- Keep the gateway as the only service that can send `X-User-Id`.
- Enforce mTLS or a service mesh between gateway and engine.
- Set `COOKIE_SECURE=true`, `TRUST_PROXY=true`, and a strict
  `FRONTEND_ORIGIN` behind the trusted edge.
- Add CSRF tokens and server-side session revocation before public use.

## Matching engine

- Keep exactly one writer per market or shard. Determinism beats horizontal
  scaling here.
- Write every accepted command to an append-only log before acknowledging.
- Snapshot state periodically and support replay from a sequence number.
- Run a warm standby that tails the log; promote only through a controlled
  leader-election process.
- Never expose the engine to the public internet; its only caller is the
  gateway.

## PostgreSQL

- Use a managed primary with synchronous or asynchronous replicas.
- Put PgBouncer in front of the primary for connection pooling.
- Enforce least-privilege roles: a migration role and a runtime DML role.
- Enable point-in-time recovery, encrypted backups, and quarterly restore
  drills. Define explicit RPO/RTO targets.
- Store secrets in a managed secret manager, not in `.env` or CI variables.

## AI and MCP

- Run AI workers in an isolated network namespace with egress allow-lists.
- Give each worker a short-lived MCP session and no database credentials.
- Put OAuth 2.1 in front of MCP; issue per-user, per-scope tokens.
- Keep MCP read-only. Any execution tool requires human confirmation, hard
  notional/velocity limits, immutable audit events, and a global kill switch.
- Treat all model and tool output as untrusted input.

## Observability and operations

- OpenTelemetry traces across web → gateway → engine → database.
- Prometheus metrics: request rate, latency histogram, error rate, saturation,
  engine command latency, book depth, WebSocket connections, rate-limit drops.
- Structured logs with request IDs; ship audit events to immutable storage.
- SLOs and alerts: availability, p99 latency, error budget burn, replication
  lag, engine standby lag, failed logins, and rate-limit spikes.
- Runbooks for database failover, engine promotion, key rotation, and abuse
  response.

## Supply chain and delivery

- Build images in CI, scan them, generate an SBOM, and sign with Cosign.
- Pin base images by digest and dependencies with lockfiles.
- Deploy with blue/green or canary releases; never mutate running containers.
- Keep migrations backward compatible and reversible.
- Require review, signed commits, and protected branches on `main`.

## Go-live gate

Do not accept real funds or real user data until an independent security audit,
penetration test, legal/compliance review, KYC/AML program, custody design, and
disaster-recovery exercise are complete. The MVP is an educational simulation.
